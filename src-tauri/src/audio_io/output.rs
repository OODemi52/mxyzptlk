use std::sync::atomic::{AtomicBool, AtomicU32, AtomicU64, AtomicUsize, Ordering};
use std::sync::{Arc, Mutex};
use std::time::{Duration, SystemTime, UNIX_EPOCH};

use cpal::traits::{DeviceTrait, HostTrait, StreamTrait};
use cpal::{
    FromSample, Sample, SampleFormat, SizedSample, Stream, StreamConfig, SupportedStreamConfig,
    SupportedStreamConfigRange,
};
use serde::Serialize;
use tracing::info;

use mxyzptlk_audio_engine::io::{LiveBufferLimits, LiveBufferSizer};
use mxyzptlk_audio_engine::{Engine, FrameResampler};

use super::{AudioDeviceStatus, AudioIoState};

pub struct OutputSetup {
    pub device: cpal::Device,
    pub config: StreamConfig,
    pub sample_format: SampleFormat,
    pub output_channels: usize,
    pub sample_rate: u32,
}

#[derive(Clone, Debug, Serialize)]
pub struct OutputDeviceInfo {
    pub id: String,
    pub name: String,
    pub is_default: bool,
}

#[derive(Clone, Copy)]
struct OutputFormat {
    sample_rate: u32,
    channels: usize,
}

pub struct OutputStream {
    _stream: Stream,
}

#[derive(Clone)]
struct CallbackToken {
    generation: u64,
    active_generation: Arc<AtomicU64>,
    completed_frames: Arc<AtomicU64>,
}

impl CallbackToken {
    fn is_active(&self) -> bool {
        self.active_generation.load(Ordering::Acquire) == self.generation
    }
}

struct ProgramStreamContext {
    engine: Arc<Mutex<Engine>>,
    output_channels: usize,
    engine_sample_rate: u32,
    monitor_bridge: Arc<MonitorBridge>,
    token: CallbackToken,
}

struct MonitorStreamContext {
    output_channels: usize,
    engine_sample_rate: u32,
    monitor_bridge: Arc<MonitorBridge>,
    token: CallbackToken,
}

pub struct MonitorBridge {
    left: Vec<AtomicU32>,
    right: Vec<AtomicU32>,
    write_index: AtomicUsize,
    read_index: AtomicUsize,
    enabled: AtomicBool,
    generation: AtomicU64,
    program_period_frames: AtomicUsize,
    target_frames: AtomicUsize,
    primed: AtomicBool,
    dropped_frames: AtomicU64,
    underflow_frames: AtomicU64,
    pub(crate) program_overloads: AtomicU64,
    pub(crate) monitor_overloads: AtomicU64,
}

impl MonitorBridge {
    pub fn new(frame_capacity: usize) -> Self {
        let frame_capacity = frame_capacity.max(8);
        Self {
            left: (0..frame_capacity)
                .map(|_| AtomicU32::new(0.0_f32.to_bits()))
                .collect(),
            right: (0..frame_capacity)
                .map(|_| AtomicU32::new(0.0_f32.to_bits()))
                .collect(),
            write_index: AtomicUsize::new(0),
            read_index: AtomicUsize::new(0),
            enabled: AtomicBool::new(false),
            generation: AtomicU64::new(0),
            program_period_frames: AtomicUsize::new(0),
            target_frames: AtomicUsize::new(0),
            primed: AtomicBool::new(false),
            dropped_frames: AtomicU64::new(0),
            underflow_frames: AtomicU64::new(0),
            program_overloads: AtomicU64::new(0),
            monitor_overloads: AtomicU64::new(0),
        }
    }

    pub fn set_enabled(&self, enabled: bool) {
        if enabled {
            // Publish a new queue generation before allowing the producer to
            // write. The monitor callback owns read_index and will discard any
            // frames left by the previous monitor session.
            self.invalidate();
            self.enabled.store(true, Ordering::Release);
        } else {
            // Stop new writes first. An in-flight producer may publish one last
            // frame, but the generation change makes the consumer discard it.
            self.enabled.store(false, Ordering::Release);
            self.invalidate();
        }
    }

    pub fn invalidate(&self) {
        self.program_period_frames.store(0, Ordering::Relaxed);
        self.generation.fetch_add(1, Ordering::AcqRel);
        self.primed.store(false, Ordering::Relaxed);
    }

    fn generation(&self) -> u64 {
        self.generation.load(Ordering::Acquire)
    }

    fn is_enabled(&self) -> bool {
        self.enabled.load(Ordering::Acquire)
    }

    /// Discard queued data from the monitor callback.
    ///
    /// Only the SPSC consumer may call this method. Keeping lifecycle threads
    /// away from `read_index` preserves the ring's single-writer invariant.
    fn discard_pending(&self) {
        let write = self.write_index.load(Ordering::Acquire);
        self.read_index.store(write, Ordering::Release);
    }

    fn keep_latest(&self, frames_to_keep: usize) -> usize {
        let write = self.write_index.load(Ordering::Acquire);
        let read = self.read_index.load(Ordering::Relaxed);
        let buffered = write.wrapping_sub(read);
        if buffered > self.left.len() {
            return 0;
        }

        let frames_to_keep = frames_to_keep.min(buffered);
        let skipped = buffered - frames_to_keep;
        if skipped == 0 {
            return 0;
        }

        self.read_index
            .store(read.wrapping_add(skipped), Ordering::Release);
        self.dropped_frames
            .fetch_add(skipped as u64, Ordering::Relaxed);
        skipped
    }

    pub fn buffered_frames(&self) -> usize {
        let write = self.write_index.load(Ordering::Acquire);
        let read = self.read_index.load(Ordering::Acquire);
        let buffered = write.wrapping_sub(read);
        if buffered <= self.left.len() {
            buffered
        } else {
            // A third-party observer can sample the two independent cursors
            // across an update. Reporting empty is safer than a false full
            // queue; producer and consumer each have a coherent own cursor.
            0
        }
    }

    pub fn diagnostics(&self) -> (u64, u64) {
        (
            self.dropped_frames.load(Ordering::Relaxed),
            self.underflow_frames.load(Ordering::Relaxed),
        )
    }

    pub fn target_frames(&self) -> usize {
        self.target_frames.load(Ordering::Relaxed)
    }

    pub fn primed(&self) -> bool {
        self.primed.load(Ordering::Relaxed)
    }

    fn push(&self, frame: [f32; 2]) -> bool {
        if !self.enabled.load(Ordering::Acquire) {
            return false;
        }

        let write = self.write_index.load(Ordering::Relaxed);
        let read = self.read_index.load(Ordering::Acquire);
        if write.wrapping_sub(read) >= self.left.len() {
            self.dropped_frames.fetch_add(1, Ordering::Relaxed);
            return false;
        }

        let slot = write % self.left.len();
        self.left[slot].store(frame[0].to_bits(), Ordering::Relaxed);
        self.right[slot].store(frame[1].to_bits(), Ordering::Relaxed);
        self.write_index
            .store(write.wrapping_add(1), Ordering::Release);
        true
    }

    fn pop(&self, output: &mut [f32; 2]) -> bool {
        let read = self.read_index.load(Ordering::Relaxed);
        let write = self.write_index.load(Ordering::Acquire);
        if read == write {
            self.underflow_frames.fetch_add(1, Ordering::Relaxed);
            output.fill(0.0);
            return false;
        }

        let slot = read % self.left.len();
        output[0] = f32::from_bits(self.left[slot].load(Ordering::Relaxed));
        output[1] = f32::from_bits(self.right[slot].load(Ordering::Relaxed));
        self.read_index
            .store(read.wrapping_add(1), Ordering::Release);
        true
    }
}

mod manager;
pub use manager::{spawn_monitor_output_manager, spawn_output_manager, OutputManager};

fn retry_delay(attempt: u32) -> Duration {
    let exponent = attempt.saturating_sub(1).min(6);
    Duration::from_millis((250_u64 << exponent).min(10_000))
}

fn set_output_starting(state: &Arc<Mutex<AudioIoState>>, device_id: &str, generation: u64) {
    if let Ok(mut state) = state.lock() {
        state.selected_output_device_id = Some(device_id.to_string());
        state.output_status = AudioDeviceStatus::Starting;
        state.output_error = None;
        state.output_retry_attempt = 0;
        state.output_generation = generation;
        state.output_sample_rate = None;
        state.output_channels = None;
        state.output_resampling_active = false;
    }
}

fn set_output_running(
    state: &Arc<Mutex<AudioIoState>>,
    device_id: &str,
    generation: u64,
    format: OutputFormat,
    engine_sample_rate: u32,
    recovered: bool,
) {
    if let Ok(mut state) = state.lock() {
        state.selected_output_device_id = Some(device_id.to_string());
        state.output_status = AudioDeviceStatus::Running;
        state.output_error = None;
        state.output_retry_attempt = 0;
        state.output_generation = generation;
        state.output_sample_rate = Some(format.sample_rate);
        state.output_channels = Some(format.channels);
        state.output_resampling_active = format.sample_rate != engine_sample_rate;
        if recovered {
            state.output_last_recovered_at_epoch_ms = Some(now_epoch_ms());
        }
    }
}

fn set_output_recovering(
    state: &Arc<Mutex<AudioIoState>>,
    device_id: &str,
    generation: u64,
    attempt: u32,
    error: &str,
) {
    if let Ok(mut state) = state.lock() {
        if state.output_status == AudioDeviceStatus::Running {
            state.output_stream_errors = state.output_stream_errors.saturating_add(1);
        }
        state.selected_output_device_id = Some(device_id.to_string());
        state.output_status = AudioDeviceStatus::Recovering;
        state.output_error = Some(error.to_string());
        state.output_retry_attempt = attempt;
        state.output_generation = generation;
        state.output_sample_rate = None;
        state.output_channels = None;
        state.output_resampling_active = false;
    }
}

fn set_output_stopped(state: &Arc<Mutex<AudioIoState>>, generation: u64) {
    if let Ok(mut state) = state.lock() {
        state.selected_output_device_id = None;
        state.output_status = AudioDeviceStatus::Stopped;
        state.output_error = None;
        state.output_retry_attempt = 0;
        state.output_generation = generation;
        state.output_sample_rate = None;
        state.output_channels = None;
        state.output_resampling_active = false;
    }
}

fn now_epoch_ms() -> u64 {
    SystemTime::now()
        .duration_since(UNIX_EPOCH)
        .map(|duration| duration.as_millis() as u64)
        .unwrap_or(0)
}

fn set_monitor_starting(state: &Arc<Mutex<AudioIoState>>, device_id: &str, generation: u64) {
    if let Ok(mut state) = state.lock() {
        state.selected_monitor_device_id = Some(device_id.to_string());
        state.monitor_status = AudioDeviceStatus::Starting;
        state.monitor_error = None;
        state.monitor_retry_attempt = 0;
        state.monitor_generation = generation;
        state.monitor_sample_rate = None;
        state.monitor_channels = None;
        state.monitor_resampling_active = false;
    }
}

fn set_monitor_running(
    state: &Arc<Mutex<AudioIoState>>,
    device_id: &str,
    generation: u64,
    format: OutputFormat,
    engine_sample_rate: u32,
    recovered: bool,
) {
    if let Ok(mut state) = state.lock() {
        state.selected_monitor_device_id = Some(device_id.to_string());
        state.monitor_status = AudioDeviceStatus::Running;
        state.monitor_error = None;
        state.monitor_retry_attempt = 0;
        state.monitor_generation = generation;
        state.monitor_sample_rate = Some(format.sample_rate);
        state.monitor_channels = Some(format.channels);
        state.monitor_resampling_active = format.sample_rate != engine_sample_rate;
        if recovered {
            state.monitor_last_recovered_at_epoch_ms = Some(now_epoch_ms());
        }
    }
}

fn set_monitor_recovering(
    state: &Arc<Mutex<AudioIoState>>,
    device_id: &str,
    generation: u64,
    attempt: u32,
    error: &str,
) {
    if let Ok(mut state) = state.lock() {
        if state.monitor_status == AudioDeviceStatus::Running {
            state.monitor_stream_errors = state.monitor_stream_errors.saturating_add(1);
        }
        state.selected_monitor_device_id = Some(device_id.to_string());
        state.monitor_status = AudioDeviceStatus::Recovering;
        state.monitor_error = Some(error.to_string());
        state.monitor_retry_attempt = attempt;
        state.monitor_generation = generation;
        state.monitor_sample_rate = None;
        state.monitor_channels = None;
        state.monitor_resampling_active = false;
    }
}

fn set_monitor_stopped(state: &Arc<Mutex<AudioIoState>>, generation: u64) {
    if let Ok(mut state) = state.lock() {
        state.selected_monitor_device_id = None;
        state.monitor_status = AudioDeviceStatus::Stopped;
        state.monitor_error = None;
        state.monitor_retry_attempt = 0;
        state.monitor_generation = generation;
        state.monitor_sample_rate = None;
        state.monitor_channels = None;
        state.monitor_resampling_active = false;
    }
}

pub fn list_output_devices() -> Result<Vec<OutputDeviceInfo>, String> {
    let host = cpal::default_host();
    let default_id = host
        .default_output_device()
        .and_then(|device| device.id().ok())
        .map(|id| id.to_string());

    let devices = host
        .output_devices()
        .map_err(|error| error.to_string())?
        .filter_map(|device| {
            let id = device.id().ok()?.to_string();
            let name = device
                .description()
                .map(|desc| desc.name().to_string())
                .unwrap_or_else(|_| "Unknown".to_string());
            let is_default = default_id
                .as_ref()
                .map(|default| default == &id)
                .unwrap_or(false);
            Some(OutputDeviceInfo {
                id,
                name,
                is_default,
            })
        })
        .collect();

    Ok(devices)
}

pub fn select_output_setup(
    device_id: &str,
    engine_sample_rate: u32,
) -> Result<OutputSetup, String> {
    let device = select_output_device(device_id)?;
    let default = device.default_output_config().ok();
    let preferred_rate = super::preferred_rate(default.as_ref(), engine_sample_rate);
    let supported_config = device
        .supported_output_configs()
        .ok()
        .and_then(|configs| choose_output_config(configs, preferred_rate))
        .or_else(|| default.filter(super::usable_default))
        .ok_or("The selected device offers no usable output format.")?;

    let sample_format = supported_config.sample_format();
    let config = supported_config.config();
    let output_channels = config.channels as usize;
    let sample_rate = config.sample_rate;

    if output_channels == 0 {
        return Err("output device reported zero output channels".to_string());
    }

    info!(sample_rate, output_channels, "Selected output config");

    Ok(OutputSetup {
        device,
        config,
        sample_format,
        output_channels,
        sample_rate,
    })
}

fn choose_output_config(
    configs: impl IntoIterator<Item = SupportedStreamConfigRange>,
    engine_sample_rate: u32,
) -> Option<SupportedStreamConfig> {
    super::choose_stream_config(configs, 2..=u16::MAX, engine_sample_rate)
}

fn start_output(
    engine: Arc<Mutex<Engine>>,
    setup: OutputSetup,
    engine_sample_rate: u32,
    monitor_bridge: Arc<MonitorBridge>,
    token: CallbackToken,
    on_error: impl Fn(String) + Send + Sync + 'static,
) -> Result<OutputStream, String> {
    let OutputSetup {
        device,
        config,
        sample_format,
        output_channels,
        ..
    } = setup;
    let on_error: Arc<dyn Fn(String) + Send + Sync> = Arc::new(on_error);
    let context = ProgramStreamContext {
        engine,
        output_channels,
        engine_sample_rate,
        monitor_bridge,
        token,
    };

    let stream = match sample_format {
        SampleFormat::F32 => build_stream::<f32>(device, config, context, on_error),
        SampleFormat::I32 => build_stream::<i32>(device, config, context, on_error),
        SampleFormat::I16 => build_stream::<i16>(device, config, context, on_error),
        SampleFormat::I24 => build_stream::<cpal::I24>(device, config, context, on_error),
        SampleFormat::U16 => build_stream::<u16>(device, config, context, on_error),
        SampleFormat::U24 => build_stream::<cpal::U24>(device, config, context, on_error),
        _ => Err("unsupported sample format for output stream".to_string()),
    }?;

    stream.play().map_err(|error| error.to_string())?;

    Ok(OutputStream { _stream: stream })
}

fn start_monitor_output(
    setup: OutputSetup,
    engine_sample_rate: u32,
    monitor_bridge: Arc<MonitorBridge>,
    token: CallbackToken,
    on_error: impl Fn(String) + Send + Sync + 'static,
) -> Result<OutputStream, String> {
    let OutputSetup {
        device,
        config,
        sample_format,
        output_channels,
        ..
    } = setup;
    let on_error: Arc<dyn Fn(String) + Send + Sync> = Arc::new(on_error);
    let context = MonitorStreamContext {
        output_channels,
        engine_sample_rate,
        monitor_bridge,
        token,
    };

    let stream = match sample_format {
        SampleFormat::F32 => build_monitor_stream::<f32>(device, config, context, on_error),
        SampleFormat::I32 => build_monitor_stream::<i32>(device, config, context, on_error),
        SampleFormat::I16 => build_monitor_stream::<i16>(device, config, context, on_error),
        SampleFormat::I24 => build_monitor_stream::<cpal::I24>(device, config, context, on_error),
        SampleFormat::U16 => build_monitor_stream::<u16>(device, config, context, on_error),
        SampleFormat::U24 => build_monitor_stream::<cpal::U24>(device, config, context, on_error),
        _ => Err("unsupported sample format for monitor output stream".to_string()),
    }?;

    stream.play().map_err(|error| error.to_string())?;
    Ok(OutputStream { _stream: stream })
}

fn select_output_device(device_id: &str) -> Result<cpal::Device, String> {
    let host = cpal::default_host();
    let parsed_id = device_id
        .parse()
        .map_err(|error| format!("invalid output device id: {error}"))?;
    // Always use the enumerated UID, even for the device marked as default.
    // Opening the macOS default output would follow future system changes.
    host.device_by_id(&parsed_id)
        .ok_or_else(|| "selected output device is not currently available".to_string())
}

// Both hardware paths use the same mapping. In particular, a single-channel
// headset must hear the right side too. Never send audio to extra outputs.
#[inline]
fn write_output_frames<T: Sample + FromSample<f32>>(
    data: &mut [T],
    channels: usize,
    mut next: impl FnMut() -> (f32, f32),
) {
    let silence = T::from_sample(0.0);
    match channels {
        2 => {
            let (pairs, tail) = data.as_chunks_mut::<2>();
            for pair in pairs {
                let (left, right) = next();
                *pair = [T::from_sample(left), T::from_sample(right)];
            }
            tail.fill(silence);
        }
        1 => {
            for sample in data {
                let (left, right) = next();
                *sample = T::from_sample(0.5 * (left + right));
            }
        }
        0 => data.fill(silence),
        _ => {
            let mut frames = data.chunks_exact_mut(channels);
            for frame in &mut frames {
                let (left, right) = next();
                frame[0] = T::from_sample(left);
                frame[1] = T::from_sample(right);
                frame[2..].fill(silence);
            }
            frames.into_remainder().fill(silence);
        }
    }
}

fn build_stream<T>(
    device: cpal::Device,
    config: StreamConfig,
    context: ProgramStreamContext,
    on_error: Arc<dyn Fn(String) + Send + Sync>,
) -> Result<Stream, String>
where
    T: Sample + SizedSample + FromSample<f32>,
{
    let ProgramStreamContext {
        engine,
        output_channels,
        engine_sample_rate,
        monitor_bridge,
        token,
    } = context;
    let output_sample_rate = config.sample_rate;
    let faults = monitor_bridge.clone();
    let source = token.clone();
    let mut adapter =
        StereoOutputAdapter::new(engine_sample_rate, output_sample_rate, monitor_bridge);
    let error_callback = move |error: cpal::Error| {
        if source.is_active() && super::requires_rebuild(error.kind(), &faults.program_overloads) {
            on_error(error.to_string());
        }
    };

    device
        .build_output_stream(
            config,
            move |data: &mut [T], _| {
                if !token.is_active() {
                    for sample in data.iter_mut() {
                        *sample = T::from_sample(0.0);
                    }
                    return;
                }

                let Ok(mut engine) = engine.lock() else {
                    for sample in data.iter_mut() {
                        *sample = T::from_sample(0.0);
                    }
                    return;
                };

                let period = (data.len().div_ceil(output_channels) * engine_sample_rate as usize)
                    .div_ceil(output_sample_rate as usize);
                adapter
                    .monitor_bridge
                    .program_period_frames
                    .fetch_max(period, Ordering::Relaxed);
                engine.set_program_period_frames(period);
                write_output_frames(data, output_channels, || {
                    adapter.next_stereo_frame(&mut engine)
                });
                token
                    .completed_frames
                    .fetch_add((data.len() / output_channels) as u64, Ordering::Relaxed);
            },
            error_callback,
            None,
        )
        .map_err(|error| error.to_string())
}

fn build_monitor_stream<T>(
    device: cpal::Device,
    config: StreamConfig,
    context: MonitorStreamContext,
    on_error: Arc<dyn Fn(String) + Send + Sync>,
) -> Result<Stream, String>
where
    T: Sample + SizedSample + FromSample<f32>,
{
    let MonitorStreamContext {
        output_channels,
        engine_sample_rate,
        monitor_bridge,
        token,
    } = context;
    let faults = monitor_bridge.clone();
    let source = token.clone();
    let mut adapter =
        MonitorOutputAdapter::new(engine_sample_rate, config.sample_rate, monitor_bridge);
    let error_callback = move |error: cpal::Error| {
        if source.is_active() && super::requires_rebuild(error.kind(), &faults.monitor_overloads) {
            on_error(error.to_string());
        }
    };

    device
        .build_output_stream(
            config,
            move |data: &mut [T], _| {
                if !token.is_active() {
                    for sample in data.iter_mut() {
                        *sample = T::from_sample(0.0);
                    }
                    return;
                }

                adapter.begin_period(data.len().div_ceil(output_channels));
                write_output_frames(data, output_channels, || adapter.next_stereo_frame());
                token
                    .completed_frames
                    .fetch_add((data.len() / output_channels) as u64, Ordering::Relaxed);
            },
            error_callback,
            None,
        )
        .map_err(|error| error.to_string())
}

struct MonitorOutputAdapter {
    bridge: Arc<MonitorBridge>,
    resampler: FrameResampler,
    source_frame: [f32; 2],
    output_frame: [f32; 2],
    sizing: LiveBufferSizer,
    limits: LiveBufferLimits,
    bridge_generation: Option<u64>,
    primed: bool,
    fade_frames_remaining: u32,
    fade_frames_total: u32,
}

impl MonitorOutputAdapter {
    fn new(engine_sample_rate: u32, output_sample_rate: u32, bridge: Arc<MonitorBridge>) -> Self {
        let nominal = ((engine_sample_rate as usize * 12) / 1_000).max(32);
        let mut sizing = LiveBufferSizer::new(nominal, output_sample_rate);
        let limits = sizing.observe(0, 0, bridge.left.len(), 0);
        let fade_frames_total = (output_sample_rate / 50).max(1);
        Self {
            bridge,
            resampler: FrameResampler::new(2, engine_sample_rate, output_sample_rate),
            source_frame: [0.0; 2],
            output_frame: [0.0; 2],
            sizing,
            limits,
            bridge_generation: None,
            primed: false,
            fade_frames_remaining: fade_frames_total,
            fade_frames_total,
        }
    }

    fn begin_period(&mut self, frames: usize) {
        self.sync_generation();
        self.update_limits(frames, self.bridge.buffered_frames());
    }

    fn update_limits(&mut self, frames: usize, buffered: usize) {
        // Several Program callbacks can arrive between Monitor reads. Keep
        // the widest burst from both devices in the same engine-rate units.
        let monitor = (frames as f64 * self.resampler.base_ratio()).ceil() as usize;
        let program = self.bridge.program_period_frames.swap(0, Ordering::Relaxed);
        self.limits = self.sizing.observe(
            monitor.max(program),
            frames,
            self.bridge.left.len(),
            buffered,
        );
        self.bridge
            .target_frames
            .store(self.limits.target, Ordering::Relaxed);
    }

    fn sync_generation(&mut self) {
        let generation = self.bridge.generation();
        if self.bridge_generation != Some(generation) {
            self.bridge.discard_pending();
            self.reset_audio();
            self.sizing.reset();
            self.limits = self.sizing.observe(0, 0, self.bridge.left.len(), 0);
            self.bridge_generation = Some(generation);
        }
    }

    fn next_stereo_frame(&mut self) -> (f32, f32) {
        self.sync_generation();
        if !self.bridge.is_enabled() {
            return (0.0, 0.0);
        }

        let mut buffered = self.bridge.buffered_frames();
        if buffered >= self.limits.high || (!self.primed && buffered >= self.limits.target) {
            // Program can publish its first large burst in the middle of
            // this callback. Account for it before a prime or destructive
            // trim, without advancing the clock window a second time.
            self.update_limits(0, buffered);
        }
        if buffered >= self.limits.high {
            self.bridge.keep_latest(self.limits.target);
            self.reset_audio();
            buffered = self.bridge.buffered_frames();
        }

        if !self.primed {
            if buffered < self.limits.target {
                return (0.0, 0.0);
            }
            self.primed = true;
            self.bridge.primed.store(true, Ordering::Relaxed);
            self.fade_frames_remaining = self.fade_frames_total;
        }

        let target = self.limits.target as f64;
        let occupancy_error = (buffered as f64 - target) / target;
        self.resampler
            .set_ratio_scale(1.0 + (occupancy_error * 0.005).clamp(-0.005, 0.005));

        while self.resampler.buffered_frames() < self.resampler.required_input_frames() {
            if !self.bridge.pop(&mut self.source_frame) {
                self.reset_audio();
                return (0.0, 0.0);
            }
            let _ = self.resampler.push_frame(&self.source_frame);
        }

        if !self.resampler.output_frame(&mut self.output_frame) {
            return (0.0, 0.0);
        }

        let fade = if self.fade_frames_remaining == 0 {
            1.0
        } else {
            let completed = self.fade_frames_total - self.fade_frames_remaining;
            self.fade_frames_remaining -= 1;
            completed as f32 / self.fade_frames_total as f32
        };

        (
            sanitize_output_sample(self.output_frame[0] * fade),
            sanitize_output_sample(self.output_frame[1] * fade),
        )
    }

    fn reset_audio(&mut self) {
        self.resampler.reset();
        self.source_frame.fill(0.0);
        self.output_frame.fill(0.0);
        self.primed = false;
        self.bridge.primed.store(false, Ordering::Relaxed);
        self.fade_frames_remaining = self.fade_frames_total;
    }
}

struct StereoOutputAdapter {
    resampler: Option<FrameResampler>,
    engine_frame: [f32; 2],
    output_frame: [f32; 2],
    monitor_bridge: Arc<MonitorBridge>,
    fade_frames_remaining: u32,
    fade_frames_total: u32,
}

impl StereoOutputAdapter {
    fn new(
        engine_sample_rate: u32,
        output_sample_rate: u32,
        monitor_bridge: Arc<MonitorBridge>,
    ) -> Self {
        let resampler = if engine_sample_rate == output_sample_rate {
            None
        } else {
            Some(FrameResampler::new(
                2,
                engine_sample_rate,
                output_sample_rate,
            ))
        };

        let fade_frames_total = (output_sample_rate / 50).max(1);

        Self {
            resampler,
            engine_frame: [0.0; 2],
            output_frame: [0.0; 2],
            monitor_bridge,
            fade_frames_remaining: fade_frames_total,
            fade_frames_total,
        }
    }

    fn next_stereo_frame(&mut self, engine: &mut Engine) -> (f32, f32) {
        let (left, right) = if let Some(resampler) = self.resampler.as_mut() {
            while resampler.buffered_frames() < resampler.required_input_frames() {
                let frame = engine.next_output_frame();
                self.engine_frame = frame.program;
                if resampler.push_frame(&self.engine_frame) {
                    self.monitor_bridge.push(frame.monitor);
                } else {
                    break;
                }
            }

            if resampler.output_frame(&mut self.output_frame) {
                (self.output_frame[0], self.output_frame[1])
            } else {
                (0.0, 0.0)
            }
        } else {
            let frame = engine.next_output_frame();
            self.monitor_bridge.push(frame.monitor);
            (frame.program[0], frame.program[1])
        };

        let fade = if self.fade_frames_remaining == 0 {
            1.0
        } else {
            let completed = self.fade_frames_total - self.fade_frames_remaining;
            self.fade_frames_remaining -= 1;
            completed as f32 / self.fade_frames_total as f32
        };

        (
            sanitize_output_sample(left * fade),
            sanitize_output_sample(right * fade),
        )
    }
}

fn sanitize_output_sample(sample: f32) -> f32 {
    if sample.is_finite() {
        sample.clamp(-1.0, 1.0)
    } else {
        0.0
    }
}

#[cfg(test)]
mod soundcheck;

#[cfg(test)]
mod tests {
    use std::sync::atomic::Ordering;
    use std::sync::{Arc, Mutex};
    use std::thread;

    use cpal::{
        SampleFormat, SupportedBufferSize, SupportedStreamConfig, SupportedStreamConfigRange,
    };
    use mxyzptlk_audio_engine::{Engine, EngineConfiguration};

    use super::{
        choose_output_config, spawn_monitor_output_manager, spawn_output_manager,
        AudioDeviceStatus, AudioIoState, MonitorBridge, MonitorOutputAdapter,
    };

    fn output_range(
        channels: u16,
        minimum_rate: u32,
        maximum_rate: u32,
        sample_format: SampleFormat,
    ) -> SupportedStreamConfigRange {
        SupportedStreamConfigRange::new(
            channels,
            minimum_rate,
            maximum_rate,
            SupportedBufferSize::Unknown,
            sample_format,
        )
    }

    #[test]
    fn physical_outputs_preserve_lr_fold_mono_and_silence_unused_and_partial_frames() {
        for width in [1, 2, 3, 8, 32] {
            let mut buf = vec![f32::NAN; width * 4 + usize::from(width > 1)];
            let mut source = [(0.5, 0.), (0., 0.75), (-0.5, 0.5), (-0.25, -0.25)].into_iter();
            super::write_output_frames(&mut buf, width, || source.next().unwrap());
            assert_eq!(source.len(), 0);
            if width == 1 {
                assert_eq!(buf, [0.25, 0.375, 0., -0.25]);
            } else {
                assert_eq!(&buf[..2], &[0.5, 0.]);
                assert_eq!(&buf[width..width + 2], &[0., 0.75]);
                assert_eq!(&buf[2 * width..2 * width + 2], &[-0.5, 0.5]);
                assert_eq!(&buf[3 * width..3 * width + 2], &[-0.25, -0.25]);
                assert_eq!(buf[4 * width], 0.);
                assert!(buf
                    .iter()
                    .enumerate()
                    .filter(|(i, _)| i % width >= 2)
                    .all(|(_, v)| *v == 0.));
            }
        }
        let mut pcm = [0_i16; 2];
        super::write_output_frames(&mut pcm, 2, || (0.5, -0.25));
        assert_eq!(pcm, [16384, -8192]);
    }

    #[test]
    fn output_config_prefers_stereo_float_at_engine_rate() {
        let selected = choose_output_config(
            [
                output_range(8, 48_000, 96_000, SampleFormat::F32),
                output_range(2, 48_000, 48_000, SampleFormat::I16),
                output_range(2, 44_100, 96_000, SampleFormat::F32),
            ],
            48_000,
        )
        .unwrap();

        assert_eq!(selected.channels(), 2);
        assert_eq!(selected.sample_rate(), 48_000);
        assert_eq!(selected.sample_format(), SampleFormat::F32);
    }

    #[test]
    fn output_config_preserves_stereo_when_only_mono_matches_engine_rate() {
        let default =
            SupportedStreamConfig::new(2, 44_100, SupportedBufferSize::Unknown, SampleFormat::F32);
        let selected = choose_output_config(
            [
                output_range(1, 48_000, 48_000, SampleFormat::F32),
                output_range(2, 48_000, 48_000, SampleFormat::F64),
                output_range(2, 44_100, 44_100, SampleFormat::F32),
            ],
            48_000,
        )
        .unwrap();

        assert_eq!(selected, default);
    }

    #[test]
    fn manager_shutdown_releases_its_runtime_state() {
        let configuration = EngineConfiguration {
            sample_rate: 48_000,
            block_size: 64,
            channel_count: 2,
            bus_count: 1,
        };
        let (_input_sender, input_receiver) =
            mxyzptlk_audio_engine::input_swap_channel(configuration);
        let engine = Arc::new(Mutex::new(Engine::new(configuration, input_receiver)));
        let engine_weak = Arc::downgrade(&engine);
        let state = Arc::new(Mutex::new(AudioIoState::new(configuration.sample_rate)));
        let bridge = Arc::new(MonitorBridge::new(64));

        let output = spawn_output_manager(
            engine.clone(),
            configuration.sample_rate,
            state.clone(),
            bridge.clone(),
        );
        drop(engine);
        drop(output);
        assert!(engine_weak.upgrade().is_none());

        let monitor =
            spawn_monitor_output_manager(configuration.sample_rate, state, bridge.clone());
        drop(monitor);
        assert_eq!(Arc::strong_count(&bridge), 1);
    }

    #[test]
    fn clearing_program_output_disarms_and_advances_generation() {
        let configuration = EngineConfiguration {
            sample_rate: 48_000,
            block_size: 64,
            channel_count: 2,
            bus_count: 1,
        };
        let (_input_sender, input_receiver) =
            mxyzptlk_audio_engine::input_swap_channel(configuration);
        let engine = Arc::new(Mutex::new(Engine::new(configuration, input_receiver)));
        let state = Arc::new(Mutex::new(AudioIoState::new(configuration.sample_rate)));
        {
            let mut state = state.lock().expect("audio state lock");
            state.selected_output_device_id = Some("previous-device".to_string());
            state.output_status = AudioDeviceStatus::Recovering;
            state.output_error = Some("previous error".to_string());
            state.output_retry_attempt = 4;
            state.output_sample_rate = Some(44_100);
            state.output_resampling_active = true;
        }
        let bridge = Arc::new(MonitorBridge::new(64));
        bridge.set_enabled(true);
        let bridge_generation = bridge.generation();
        let manager = spawn_output_manager(
            engine,
            configuration.sample_rate,
            state.clone(),
            bridge.clone(),
        );

        manager.clear_device().expect("clear program output");

        let state = state.lock().expect("audio state lock");
        assert_eq!(state.selected_output_device_id, None);
        assert_eq!(state.output_status, AudioDeviceStatus::Stopped);
        assert_eq!(state.output_error, None);
        assert_eq!(state.output_retry_attempt, 0);
        assert_eq!(state.output_generation, 1);
        assert_eq!(state.output_sample_rate, None);
        assert!(!state.output_resampling_active);
        assert_ne!(bridge.generation(), bridge_generation);
    }

    #[test]
    fn monitor_bridge_preserves_stereo_frames_across_cursor_wrap() {
        let bridge = MonitorBridge::new(8);
        let start = usize::MAX - 1;
        bridge.write_index.store(start, Ordering::Relaxed);
        bridge.read_index.store(start, Ordering::Relaxed);
        bridge.set_enabled(true);

        assert!(bridge.push([1.0, -1.0]));
        assert!(bridge.push([2.0, -2.0]));
        assert!(bridge.push([3.0, -3.0]));

        let mut frame = [0.0; 2];
        for expected in [1.0_f32, 2.0, 3.0] {
            assert!(bridge.pop(&mut frame));
            assert_eq!(frame, [expected, -expected]);
        }
        assert_eq!(bridge.buffered_frames(), 0);
    }

    #[test]
    fn monitor_bridge_is_spsc_safe_under_load() {
        const FRAME_COUNT: usize = 50_000;
        let bridge = Arc::new(MonitorBridge::new(1_024));
        bridge.set_enabled(true);

        let producer_bridge = bridge.clone();
        let producer = thread::spawn(move || {
            for index in 0..FRAME_COUNT {
                let sample = index as f32;
                while !producer_bridge.push([sample, -sample]) {
                    thread::yield_now();
                }
            }
        });

        let mut frame = [0.0; 2];
        for expected in 0..FRAME_COUNT {
            while !bridge.pop(&mut frame) {
                thread::yield_now();
            }
            let sample = expected as f32;
            assert_eq!(frame, [sample, -sample]);
        }

        producer.join().expect("producer thread panicked");
        assert_eq!(bridge.buffered_frames(), 0);
    }

    #[test]
    fn new_monitor_generation_discards_stale_audio_on_consumer() {
        let bridge = Arc::new(MonitorBridge::new(64));
        let mut adapter = MonitorOutputAdapter::new(48_000, 48_000, bridge.clone());

        assert_eq!(adapter.next_stereo_frame(), (0.0, 0.0));
        bridge.set_enabled(true);
        for _ in 0..32 {
            assert!(bridge.push([0.75, -0.75]));
        }

        // The callback, not the lifecycle thread, owns the reset of read_index.
        assert_eq!(adapter.next_stereo_frame(), (0.0, 0.0));
        assert_eq!(bridge.buffered_frames(), 0);

        for _ in 0..32 {
            assert!(bridge.push([0.25, -0.25]));
        }
        for _ in 0..8 {
            let (left, right) = adapter.next_stereo_frame();
            assert!(left.is_finite());
            assert!(right.is_finite());
            assert!(left >= 0.0);
            assert!(right <= 0.0);
        }
        assert!(bridge.buffered_frames() < 32);
    }

    #[test]
    fn monitor_adapter_drops_stale_backlog_at_high_watermark() {
        let bridge = Arc::new(MonitorBridge::new(64));
        let mut adapter = MonitorOutputAdapter::new(48_000, 48_000, bridge.clone());
        let _ = adapter.next_stereo_frame();
        bridge.set_enabled(true);
        let _ = adapter.next_stereo_frame();

        for _ in 0..56 {
            assert!(bridge.push([0.5, 0.5]));
        }
        let _ = adapter.next_stereo_frame();

        let (dropped, _) = bridge.diagnostics();
        assert!(dropped >= 24);
        assert!(bridge.buffered_frames() <= adapter.limits.target);
    }

    #[test]
    fn queue_reserve_covers_unequal_hardware_callback_sizes_and_rates() {
        for (program, monitor, rate) in [
            (256, 256, 48_000),
            (1_024, 1_024, 48_000),
            (2_048, 256, 48_000),
            (256, 1_024, 44_100),
            (256, 1_024, 8_000),
            (512, 512, 96_000),
        ] {
            let bridge = Arc::new(MonitorBridge::new(
                mxyzptlk_audio_engine::io::live_buffer_capacity(48_000),
            ));
            let mut adapter = MonitorOutputAdapter::new(48_000, rate, bridge.clone());
            bridge.set_enabled(true);
            let mut written = 0;
            let mut played = 0;
            let mut peak = 0.0_f32;
            while played < rate as usize / 2 {
                while written * (rate as usize) <= played * 48_000 {
                    bridge
                        .program_period_frames
                        .fetch_max(program, Ordering::Relaxed);
                    for _ in 0..program {
                        assert!(bridge.push([0.25, -0.25]));
                    }
                    written += program;
                }
                adapter.begin_period(monitor);
                for _ in 0..monitor {
                    let frame = adapter.next_stereo_frame();
                    peak = peak.max(frame.0);
                    assert_eq!(frame.0, -frame.1);
                }
                played += monitor;
            }
            assert!(bridge.primed());
            assert!(peak > 0.24);
            assert_eq!(
                bridge.diagnostics(),
                (0, 0),
                "{program} / {monitor} at {rate}"
            );
        }
    }

    #[test]
    fn program_burst_during_a_monitor_callback_cannot_trigger_an_early_prime_or_trim() {
        let bridge = Arc::new(MonitorBridge::new(
            mxyzptlk_audio_engine::io::live_buffer_capacity(48_000),
        ));
        let mut adapter = MonitorOutputAdapter::new(48_000, 48_000, bridge.clone());
        bridge.set_enabled(true);
        adapter.begin_period(256);
        assert_eq!(bridge.target_frames(), 576);
        bridge
            .program_period_frames
            .fetch_max(4_096, Ordering::Relaxed);
        for _ in 0..4_096 {
            assert!(bridge.push([0.25; 2]));
        }
        for _ in 0..256 {
            assert_eq!(adapter.next_stereo_frame(), (0.0, 0.0));
        }
        assert_eq!(bridge.target_frames(), 8_192);
        assert!(!bridge.primed());
        assert_eq!(bridge.buffered_frames(), 4_096);
        assert_eq!(bridge.diagnostics(), (0, 0));
    }

    #[test]
    fn alternating_monitor_and_program_periods_do_not_reprime_or_skip_audio() {
        for (program, monitor) in [
            (&[256][..], &[1_024, 256][..]),
            (&[256], &[2_048, 256]),
            (&[256], &[4_096]),
            (&[4_096], &[256]),
            (&[2_048, 256], &[4_096, 256]),
            (&[4_096, 256], &[4_096]),
        ] {
            let bridge = Arc::new(MonitorBridge::new(
                mxyzptlk_audio_engine::io::live_buffer_capacity(48_000),
            ));
            let mut adapter = MonitorOutputAdapter::new(48_000, 48_000, bridge.clone());
            bridge.set_enabled(true);
            let mut written = 0;
            let mut played = 0;
            let mut bursts = program.iter().copied().cycle();
            for period in monitor.iter().copied().cycle() {
                while written <= played {
                    let frames = bursts.next().unwrap();
                    bridge
                        .program_period_frames
                        .fetch_max(frames, Ordering::Relaxed);
                    for _ in 0..frames {
                        assert!(bridge.push([0.5; 2]));
                    }
                    written += frames;
                }
                adapter.begin_period(period);
                for _ in 0..period {
                    let sample = adapter.next_stereo_frame().0;
                    if played >= 16_384 {
                        assert!(sample > 0.1, "{program:?} / {monitor:?} at {played}");
                    }
                    played += 1;
                }
                if played >= 32_768 {
                    break;
                }
            }
            let peak = program.iter().chain(monitor).max().unwrap();
            assert_eq!(bridge.target_frames(), peak * 2);
            for _ in 0..112 {
                bridge
                    .program_period_frames
                    .fetch_max(256, Ordering::Relaxed);
                for _ in 0..256 {
                    assert!(bridge.push([0.5; 2]));
                }
                adapter.begin_period(256);
                for _ in 0..256 {
                    assert!(adapter.next_stereo_frame().0 > 0.1);
                }
            }
            assert!(bridge.primed());
            assert_eq!(bridge.target_frames(), 576);
            assert_eq!(bridge.diagnostics(), (0, 0), "{program:?} / {monitor:?}");
        }
    }

    #[test]
    fn waiting_for_program_is_silent_and_a_real_starvation_counts_once_until_reprimed() {
        let bridge = Arc::new(MonitorBridge::new(8_192));
        let mut adapter = MonitorOutputAdapter::new(48_000, 48_000, bridge.clone());
        bridge.set_enabled(true);
        adapter.begin_period(256);
        for _ in 0..4_000 {
            assert_eq!(adapter.next_stereo_frame(), (0.0, 0.0));
        }
        assert_eq!(bridge.diagnostics(), (0, 0));
        for _ in 0..bridge.target_frames() {
            assert!(bridge.push([0.25; 2]));
        }
        let _ = adapter.next_stereo_frame();
        assert!(bridge.primed());
        for _ in 0..4_000 {
            let _ = adapter.next_stereo_frame();
        }
        assert_eq!(bridge.diagnostics(), (0, 1));
        assert!(!bridge.primed());
    }

    #[test]
    fn device_stream_errors_exclude_failed_setup_and_repeat_retries() {
        let state = Arc::new(Mutex::new(AudioIoState::new(48_000)));
        super::set_output_starting(&state, "program", 1);
        super::set_output_recovering(&state, "program", 1, 1, "unavailable");
        super::set_monitor_starting(&state, "monitor", 2);
        super::set_monitor_recovering(&state, "monitor", 2, 1, "unavailable");
        assert_eq!(state.lock().unwrap().output_stream_errors, 0);
        assert_eq!(state.lock().unwrap().monitor_stream_errors, 0);

        super::set_output_running(
            &state,
            "program",
            1,
            super::OutputFormat {
                sample_rate: 48_000,
                channels: 2,
            },
            48_000,
            true,
        );
        super::set_monitor_running(
            &state,
            "monitor",
            2,
            super::OutputFormat {
                sample_rate: 44_100,
                channels: 1,
            },
            48_000,
            true,
        );
        assert_eq!(state.lock().unwrap().output_channels, Some(2));
        assert_eq!(state.lock().unwrap().monitor_channels, Some(1));
        for attempt in 1..4 {
            super::set_output_recovering(&state, "program", 1, attempt, "lost");
            super::set_monitor_recovering(&state, "monitor", 2, attempt, "lost");
        }
        let state = state.lock().unwrap();
        assert_eq!(state.output_channels, None);
        assert_eq!(state.monitor_channels, None);
        assert_eq!(state.output_stream_errors, 1);
        assert_eq!(state.monitor_stream_errors, 1);
        assert_eq!(state.selected_output_device_id.as_deref(), Some("program"));
        assert_eq!(state.selected_monitor_device_id.as_deref(), Some("monitor"));
    }

    #[test]
    fn drift_controller_keeps_independent_clocks_bounded() {
        let bridge = Arc::new(MonitorBridge::new(2_400));
        let mut adapter = MonitorOutputAdapter::new(48_000, 48_000, bridge.clone());
        let _ = adapter.next_stereo_frame();
        bridge.set_enabled(true);
        let _ = adapter.next_stereo_frame();

        for _ in 0..adapter.limits.target {
            assert!(bridge.push([0.1, -0.1]));
        }

        // Model a monitor clock running 3,000 ppm faster than the program
        // clock. This exaggerated margin would empty the queue during the test
        // without adaptive resampling.
        let mut source_phase = 0.0_f64;
        for _ in 0..200_000 {
            source_phase += 0.997;
            while source_phase >= 1.0 {
                assert!(bridge.push([0.1, -0.1]));
                source_phase -= 1.0;
            }
            let _ = adapter.next_stereo_frame();
        }

        let buffered = bridge.buffered_frames();
        let (dropped, underflowed) = bridge.diagnostics();
        assert_eq!(dropped, 0);
        assert_eq!(underflowed, 0);
        assert!(buffered > adapter.limits.target / 4);
        assert!(buffered < adapter.limits.target * 3 / 2);
    }

    #[test]
    fn drift_controller_handles_a_slower_monitor_clock() {
        let bridge = Arc::new(MonitorBridge::new(2_400));
        let mut adapter = MonitorOutputAdapter::new(48_000, 48_000, bridge.clone());
        let _ = adapter.next_stereo_frame();
        bridge.set_enabled(true);
        let _ = adapter.next_stereo_frame();

        for _ in 0..adapter.limits.target {
            assert!(bridge.push([0.1, -0.1]));
        }

        // The inverse 3,000 ppm mismatch would grow beyond the intended
        // latency window during this test without adaptive resampling.
        let mut source_phase = 0.0_f64;
        for _ in 0..200_000 {
            source_phase += 1.003;
            while source_phase >= 1.0 {
                assert!(bridge.push([0.1, -0.1]));
                source_phase -= 1.0;
            }
            let _ = adapter.next_stereo_frame();
        }

        let buffered = bridge.buffered_frames();
        let (dropped, underflowed) = bridge.diagnostics();
        assert_eq!(dropped, 0);
        assert_eq!(underflowed, 0);
        assert!(buffered > adapter.limits.target);
        assert!(buffered < adapter.limits.target * 2);
    }
}
