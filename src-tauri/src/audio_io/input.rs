use std::sync::atomic::{AtomicU64, Ordering};
use std::sync::mpsc::{channel, Receiver, RecvTimeoutError, Sender};
use std::sync::{Arc, Mutex};
use std::thread::{self, JoinHandle};
use std::time::{Duration, Instant, SystemTime, UNIX_EPOCH};

use cpal::traits::{DeviceTrait, HostTrait, StreamTrait};
use cpal::{FromSample, Sample, SampleFormat, SizedSample, Stream, StreamConfig};
use serde::Serialize;
use tracing::{info, warn};

use mxyzptlk_audio_engine::io::{
    live_buffer_capacity, live_input_tap, LiveInputMetrics, LiveInputSink,
};
use mxyzptlk_audio_engine::{
    EngineConfiguration, InputController, InputFormat, InputSource, InputSwap, SignalState,
};

use super::watch::{StreamWatch, POLL_INTERVAL as MANAGER_POLL_INTERVAL, STALL_TIMEOUT};
use super::{AudioDeviceStatus, AudioIoState};
use crate::recording::buffer::{RecordBuffer, INPUT_LOST};

const DIAGNOSTIC_INTERVAL: Duration = Duration::from_secs(1);
#[derive(Clone, Debug, Serialize)]
pub struct InputDeviceInfo {
    pub id: String,
    pub name: String,
    pub is_default: bool,
}

#[derive(Default)]
pub struct InputDiagnostics {
    dropped_frames: AtomicU64,
    partial_samples: AtomicU64,
    overloads: AtomicU64,
    stream_errors: AtomicU64,
    pub(crate) live: Arc<LiveInputMetrics>,
}

impl InputDiagnostics {
    pub(crate) fn overloads(&self) -> u64 {
        self.overloads.load(Ordering::Relaxed)
    }

    pub fn counters(&self) -> (u64, u64, u64) {
        (
            self.dropped_frames
                .load(Ordering::Relaxed)
                .saturating_add(self.live.snapshot().trimmed_frames),
            self.partial_samples.load(Ordering::Relaxed),
            self.stream_errors.load(Ordering::Relaxed),
        )
    }

    fn snapshot(&self) -> DiagnosticSnapshot {
        let (dropped_frames, partial_samples, stream_errors) = self.counters();
        DiagnosticSnapshot {
            dropped_frames,
            partial_samples,
            stream_errors,
        }
    }
}

#[derive(Clone, Copy, Default)]
struct DiagnosticSnapshot {
    dropped_frames: u64,
    partial_samples: u64,
    stream_errors: u64,
}

pub struct InputManager {
    sender: Sender<InputCommand>,
    thread: Option<JoinHandle<()>>,
}

enum InputCommand {
    Select {
        device_id: String,
        reply: Sender<Result<(), String>>,
    },
    Clear {
        reply: Sender<Result<(), String>>,
    },
    Playback {
        source: InputSource,
        reply: Sender<Result<(), String>>,
    },
    Shutdown,
}

struct ActiveInput {
    watch: InputWatch,
    _stream: Stream,
}

type InputWatch = StreamWatch<InputFormat>;

struct InputRetry {
    device_id: String,
    generation: u64,
    attempt: u32,
    deadline: Instant,
}

struct ManagerContext {
    engine_sender: InputController,
    configuration: EngineConfiguration,
    audio_io_state: Arc<Mutex<AudioIoState>>,
    signal_state: SignalState,
    diagnostics: Arc<InputDiagnostics>,
    active_generation: Arc<AtomicU64>,
    failed_generation: Arc<AtomicU64>,
    record_buffer: Arc<RecordBuffer>,
}

struct OpenInput {
    active: ActiveInput,
    source: InputSource,
}

struct CallbackToken {
    generation: u64,
    active_generation: Arc<AtomicU64>,
}

impl CallbackToken {
    fn is_active(&self) -> bool {
        self.active_generation.load(Ordering::Acquire) == self.generation
    }
}

struct InputWriter {
    sink: LiveInputSink,
    completed_frames: Arc<AtomicU64>,
    frame_buffer: Vec<f32>,
    token: CallbackToken,
    diagnostics: Arc<InputDiagnostics>,
    fade_frames_remaining: u32,
    fade_frames_total: u32,
    sample_rate: u32,
    record_buffer: Arc<RecordBuffer>,
}

impl InputWriter {
    fn new(
        sink: LiveInputSink,
        sample_rate: u32,
        token: CallbackToken,
        diagnostics: Arc<InputDiagnostics>,
        record_buffer: Arc<RecordBuffer>,
    ) -> Self {
        let frame_width = sink.input_channels();
        let fade_frames_total = (sample_rate / 100).max(1);
        Self {
            sink,
            completed_frames: Arc::default(),
            frame_buffer: vec![0.0; frame_width],
            token,
            diagnostics,
            fade_frames_remaining: fade_frames_total,
            fade_frames_total,
            sample_rate,
            record_buffer,
        }
    }

    fn write<T>(&mut self, data: &[T])
    where
        T: Sample,
        f32: FromSample<T>,
    {
        if !self.token.is_active() {
            return;
        }

        let frame_width = self.frame_buffer.len();
        let mut dropped_frames = 0_u64;
        let mut frames = data.chunks_exact(frame_width);
        let frame_count = frames.len();
        let mut batch = self.sink.begin_batch(frame_count);

        for frame in &mut frames {
            if !self.token.is_active() {
                return;
            }
            if batch.is_none() && !self.record_buffer.active() {
                continue;
            }

            for (index, sample) in frame.iter().enumerate() {
                let sample = sample.to_sample::<f32>();
                self.frame_buffer[index] = if sample.is_finite() { sample } else { 0.0 };
            }
            // Capture native input before recovery fade, routing, trim, or DSP.
            // Recording continues even when the program output is unarmed.
            self.record_buffer
                .push(&self.frame_buffer, self.sample_rate);
            let Some(batch) = &mut batch else {
                continue;
            };
            if self.fade_frames_remaining != 0 {
                let completed = self.fade_frames_total - self.fade_frames_remaining;
                self.fade_frames_remaining -= 1;
                let fade = completed as f32 / self.fade_frames_total as f32;
                for sample in &mut self.frame_buffer {
                    *sample *= fade;
                }
            }
            if !batch.push_frame(&self.frame_buffer) {
                dropped_frames = dropped_frames.saturating_add(1);
            }
        }

        if dropped_frames > 0 {
            self.diagnostics
                .dropped_frames
                .fetch_add(dropped_frames, Ordering::Relaxed);
        }

        let partial_samples = frames.remainder().len() as u64;
        if partial_samples > 0 {
            self.record_buffer.fail(INPUT_LOST);
            self.diagnostics
                .partial_samples
                .fetch_add(partial_samples, Ordering::Relaxed);
        }

        // One update per completed buffer, independent of signal level,
        // recording, FIFO occupancy or whether Program is armed.
        if frame_count != 0 {
            self.completed_frames
                .fetch_add(frame_count as u64, Ordering::Relaxed);
        }
    }
}

impl InputManager {
    pub fn set_playback_source(&self, source: InputSource) -> Result<(), String> {
        let (reply, receiver) = channel();
        self.sender
            .send(InputCommand::Playback { source, reply })
            .map_err(|_| "input manager is unavailable".to_string())?;
        receiver
            .recv()
            .map_err(|_| "input manager stopped before replying".to_string())?
    }

    pub fn select_device(&self, device_id: String) -> Result<(), String> {
        let (reply, receiver) = channel();
        self.sender
            .send(InputCommand::Select { device_id, reply })
            .map_err(|_| "input manager is unavailable".to_string())?;
        receiver
            .recv()
            .map_err(|_| "input manager stopped before replying".to_string())?
    }

    pub fn clear_device(&self) -> Result<(), String> {
        let (reply, receiver) = channel();
        self.sender
            .send(InputCommand::Clear { reply })
            .map_err(|_| "input manager is unavailable".to_string())?;
        receiver
            .recv()
            .map_err(|_| "input manager stopped before replying".to_string())?
    }
}

impl Drop for InputManager {
    fn drop(&mut self) {
        let _ = self.sender.send(InputCommand::Shutdown);
        if let Some(thread) = self.thread.take() {
            if thread.thread().id() != thread::current().id() {
                let _ = thread.join();
            }
        }
    }
}

pub fn spawn_input_manager(
    engine_sender: InputController,
    configuration: EngineConfiguration,
    audio_io_state: Arc<Mutex<AudioIoState>>,
    signal_state: SignalState,
    diagnostics: Arc<InputDiagnostics>,
    record_buffer: Arc<RecordBuffer>,
) -> InputManager {
    let (sender, receiver) = channel();
    let active_generation = Arc::new(AtomicU64::new(0));
    let failed_generation = Arc::new(AtomicU64::new(0));
    let thread = thread::Builder::new()
        .name("mxyzptlk-input-manager".to_string())
        .spawn(move || {
            run_input_manager(
                receiver,
                ManagerContext {
                    engine_sender,
                    configuration,
                    audio_io_state,
                    signal_state,
                    diagnostics,
                    active_generation,
                    failed_generation,
                    record_buffer,
                },
            );
        })
        .expect("failed to start input manager");

    InputManager {
        sender,
        thread: Some(thread),
    }
}

impl ManagerContext {
    /// The manager owns retirement. Both a CPAL fault and a lost callback
    /// stream follow this path before the exact selected UID is retried.
    fn poll_input(&self, watch: &mut InputWatch, now: Instant) -> Option<InputRetry> {
        // Only this manager writes the active generation. A retired watch
        // can neither stop another recording nor announce a false recovery.
        if self.active_generation.load(Ordering::Acquire) != watch.generation {
            return None;
        }
        let failed = self.failed_generation.load(Ordering::Acquire) == watch.generation;
        let waiting_for_frames = watch.retry_attempt != 0 && watch.last_frames == 0;
        if !failed && !watch.stalled(now) {
            if waiting_for_frames && watch.last_frames != 0 {
                info!(
                    device_id = %watch.device_id,
                    generation = watch.generation,
                    attempts = watch.retry_attempt,
                    "Input device recovered"
                );
                set_input_running(
                    &self.audio_io_state,
                    &watch.device_id,
                    watch.generation,
                    watch.format,
                    self.configuration.sample_rate,
                    true,
                );
                self.signal_state
                    .input_status
                    .set_status(true, watch.format.channels);
            }
            return None;
        }
        self.active_generation.store(0, Ordering::Release);

        let reason = if failed {
            "input stream reported an error".to_string()
        } else {
            self.diagnostics
                .stream_errors
                .fetch_add(1, Ordering::Relaxed);
            format!("No input frames for {} seconds", STALL_TIMEOUT.as_secs())
        };
        let clear_error =
            clear_engine_input(&self.engine_sender, &self.signal_state, watch.generation).err();
        let error = combine_errors(reason, clear_error);
        let attempt = watch.next_attempt(watch.format.sample_rate);
        // Invalidate old callback tokens permanently, including on a retry
        // that succeeds while a new recording is still being prepared.
        let generation = watch.generation.wrapping_add(1).max(1);
        warn!(
            device_id = %watch.device_id,
            generation = watch.generation,
            %error,
            attempt,
            "Input stream failed; retrying exact device"
        );
        set_input_recovering(
            &self.audio_io_state,
            &watch.device_id,
            generation,
            attempt,
            &error,
        );
        // Publish the state first so a simultaneous recording start either
        // sees Recovering or is stopped here. Never resume across the gap.
        self.record_buffer.fail(INPUT_LOST);
        Some(InputRetry {
            device_id: watch.device_id.clone(),
            generation,
            attempt,
            deadline: now + retry_delay(attempt),
        })
    }
}

fn run_input_manager(receiver: Receiver<InputCommand>, context: ManagerContext) {
    let ManagerContext {
        engine_sender,
        configuration,
        audio_io_state,
        signal_state,
        diagnostics,
        active_generation,
        failed_generation,
        record_buffer,
    } = &context;
    let configuration = *configuration;
    let mut generation = 0_u64;
    let mut active: Option<ActiveInput> = None;
    let mut retry: Option<InputRetry> = None;
    let mut last_diagnostics = DiagnosticSnapshot::default();
    let mut next_diagnostic_report = Instant::now() + DIAGNOSTIC_INTERVAL;

    loop {
        engine_sender.maintain();
        let received = if let Some(pending) = retry.as_ref() {
            let until_retry = pending.deadline.saturating_duration_since(Instant::now());
            receive_with_timeout(&receiver, until_retry.min(MANAGER_POLL_INTERVAL))
        } else {
            // Retired input buffers must also be reclaimed while the device or
            // program output is stopped, without making the callback free them.
            receive_with_timeout(&receiver, MANAGER_POLL_INTERVAL)
        };

        if Instant::now() >= next_diagnostic_report {
            report_diagnostics(diagnostics, &mut last_diagnostics);
            next_diagnostic_report = Instant::now() + DIAGNOSTIC_INTERVAL;
        }

        let command = match received {
            Received::Command(command) => Some(command),
            Received::Timeout => None,
            Received::Disconnected => break,
        };

        if let Some(command) = command {
            match command {
                InputCommand::Playback { source, reply } => {
                    record_buffer.fail(INPUT_LOST);
                    generation = generation.wrapping_add(1).max(1);
                    retry = None;
                    failed_generation.store(0, Ordering::Release);
                    active_generation.store(0, Ordering::Release);
                    drop(active.take());
                    let format = source.format;
                    let result = engine_sender
                        .send(InputSwap::Set {
                            swap_id: generation,
                            source,
                        })
                        .map_err(str::to_string);
                    if result.is_ok() {
                        signal_state.input_status.set_status(true, format.channels);
                        if let Ok(mut state) = audio_io_state.lock() {
                            state.selected_input_device_id = None;
                            state.input_status = AudioDeviceStatus::Running;
                            state.input_error = None;
                            state.input_retry_attempt = 0;
                            state.input_generation = generation;
                            state.input_sample_rate = Some(format.sample_rate);
                            state.input_channels = Some(format.channels);
                            state.input_resampling_active =
                                format.sample_rate != configuration.sample_rate;
                        }
                    } else if let Err(error) = &result {
                        signal_state.input_status.set_status(false, 0);
                        if let Ok(mut state) = audio_io_state.lock() {
                            state.selected_input_device_id = None;
                            state.input_status = AudioDeviceStatus::Stopped;
                            state.input_error = Some(error.clone());
                            state.input_retry_attempt = 0;
                            state.input_generation = generation;
                            state.input_sample_rate = None;
                            state.input_channels = None;
                            state.input_resampling_active = false;
                        }
                    }
                    let _ = reply.send(result);
                }
                InputCommand::Select { device_id, reply } => {
                    record_buffer.fail(INPUT_LOST);
                    generation = generation.wrapping_add(1).max(1);
                    retry = None;
                    failed_generation.store(0, Ordering::Release);
                    active_generation.store(generation, Ordering::Release);
                    drop(active.take());
                    set_input_starting(audio_io_state, &device_id, generation);

                    if let Err(error) = clear_engine_input(engine_sender, signal_state, generation)
                    {
                        set_input_recovering(audio_io_state, &device_id, generation, 0, &error);
                        let _ = reply.send(Err(error));
                        continue;
                    }

                    match open_input(
                        &device_id,
                        generation,
                        configuration,
                        diagnostics.clone(),
                        active_generation.clone(),
                        failed_generation.clone(),
                        record_buffer.clone(),
                    )
                    .and_then(|opened| admit_input(opened, engine_sender))
                    {
                        Ok(opened) => {
                            let format = opened.watch.format;
                            set_input_running(
                                audio_io_state,
                                &device_id,
                                generation,
                                format,
                                configuration.sample_rate,
                                false,
                            );
                            active = Some(opened);
                            let _ = reply.send(Ok(()));
                            signal_state.input_status.set_status(true, format.channels);
                        }
                        Err(error) => {
                            active_generation.store(0, Ordering::Release);
                            let attempt = 1;
                            warn!(%device_id, %error, attempt, "Failed to start selected input; retrying exact device");
                            set_input_recovering(
                                audio_io_state,
                                &device_id,
                                generation,
                                attempt,
                                &error,
                            );
                            retry = Some(InputRetry {
                                device_id,
                                generation,
                                attempt,
                                deadline: Instant::now() + retry_delay(attempt),
                            });
                            let _ = reply.send(Err(error));
                        }
                    }
                }
                InputCommand::Clear { reply } => {
                    record_buffer.fail(INPUT_LOST);
                    generation = generation.wrapping_add(1).max(1);
                    retry = None;
                    failed_generation.store(0, Ordering::Release);
                    active_generation.store(0, Ordering::Release);
                    drop(active.take());
                    let result = clear_engine_input(engine_sender, signal_state, generation);
                    set_input_stopped(audio_io_state, generation);
                    let _ = reply.send(result);
                }
                InputCommand::Shutdown => {
                    record_buffer.fail(INPUT_LOST);
                    active_generation.store(0, Ordering::Release);
                    break;
                }
            }
            continue;
        }

        if let Some(input) = &mut active {
            if let Some(pending) = context.poll_input(&mut input.watch, Instant::now()) {
                generation = pending.generation;
                drop(active.take());
                retry = Some(pending);
            }
            continue;
        }

        let Some(pending) = retry.as_ref() else {
            continue;
        };
        if pending.deadline > Instant::now() {
            continue;
        }

        let Some(mut pending) = retry.take() else {
            continue;
        };
        if pending.generation != generation {
            continue;
        }
        failed_generation.store(0, Ordering::Release);
        active_generation.store(pending.generation, Ordering::Release);

        match open_input(
            &pending.device_id,
            pending.generation,
            configuration,
            diagnostics.clone(),
            active_generation.clone(),
            failed_generation.clone(),
            record_buffer.clone(),
        )
        .and_then(|opened| admit_input(opened, engine_sender))
        {
            Ok(mut opened) => {
                // A successful play() alone is not evidence of recovery.
                // Leave the UI and recorder waiting for the first frame.
                opened.watch.retry_attempt = pending.attempt;
                active = Some(opened);
            }
            Err(error) => {
                active_generation.store(0, Ordering::Release);
                pending.attempt = pending.attempt.saturating_add(1);
                warn!(
                    device_id = %pending.device_id,
                    generation = pending.generation,
                    attempt = pending.attempt,
                    %error,
                    "Input recovery attempt failed"
                );
                set_input_recovering(
                    audio_io_state,
                    &pending.device_id,
                    pending.generation,
                    pending.attempt,
                    &error,
                );
                pending.deadline = Instant::now() + retry_delay(pending.attempt);
                retry = Some(pending);
            }
        }
    }

    active_generation.store(0, Ordering::Release);
    record_buffer.fail(INPUT_LOST);
    drop(active);
    let shutdown_generation = generation.wrapping_add(1).max(1);
    let _ = clear_engine_input(engine_sender, signal_state, shutdown_generation);
}

enum Received {
    Command(InputCommand),
    Timeout,
    Disconnected,
}

fn receive_with_timeout(receiver: &Receiver<InputCommand>, timeout: Duration) -> Received {
    match receiver.recv_timeout(timeout) {
        Ok(command) => Received::Command(command),
        Err(RecvTimeoutError::Timeout) => Received::Timeout,
        Err(RecvTimeoutError::Disconnected) => Received::Disconnected,
    }
}

fn open_input(
    device_id: &str,
    generation: u64,
    configuration: EngineConfiguration,
    diagnostics: Arc<InputDiagnostics>,
    active_generation: Arc<AtomicU64>,
    failed_generation: Arc<AtomicU64>,
    record_buffer: Arc<RecordBuffer>,
) -> Result<OpenInput, String> {
    let host = cpal::default_host();
    let parsed_id = device_id
        .parse()
        .map_err(|error| format!("invalid input device id: {error}"))?;
    let device = host
        .device_by_id(&parsed_id)
        .ok_or_else(|| "selected input device is not currently available".to_string())?;

    // An output-only UID must never start system loopback capture.
    if !device.supports_input() {
        return Err("The selected device has no available input channels.".into());
    }
    let supported_config = select_input_config(&device, configuration)?;
    let sample_format = supported_config.sample_format();
    let stream_config = supported_config.config();
    let input_format = InputFormat {
        sample_rate: stream_config.sample_rate,
        channels: stream_config.channels as usize,
    };
    if input_format.channels == 0 {
        return Err("input device reported zero input channels".to_string());
    }

    let capacity = live_buffer_capacity(input_format.sample_rate).max(configuration.block_size * 8);
    let (sink, source) = live_input_tap(input_format, capacity, diagnostics.live.clone());
    let token = CallbackToken {
        generation,
        active_generation: active_generation.clone(),
    };
    let error_diagnostics = diagnostics.clone();
    let error_record_buffer = record_buffer.clone();
    let on_error = move |error: cpal::Error| {
        if active_generation.load(Ordering::Acquire) != generation
            || !super::requires_rebuild(error.kind(), &error_diagnostics.overloads)
        {
            return;
        }
        error_record_buffer.fail(INPUT_LOST);
        error_diagnostics
            .stream_errors
            .fetch_add(1, Ordering::Relaxed);
        // A delayed error from a replaced stream must not bury the newer fault.
        failed_generation.fetch_max(generation, Ordering::Release);
    };

    let writer = InputWriter::new(
        sink,
        input_format.sample_rate,
        token,
        diagnostics,
        record_buffer,
    );
    let completed_frames = writer.completed_frames.clone();
    let stream = start_input_stream(device, stream_config, sample_format, writer, on_error)?;

    Ok(OpenInput {
        active: ActiveInput {
            watch: InputWatch::new(device_id, generation, completed_frames, input_format),
            _stream: stream,
        },
        source,
    })
}

fn admit_input(opened: OpenInput, engine_sender: &InputController) -> Result<ActiveInput, String> {
    let OpenInput { active, source } = opened;
    engine_sender
        .send(InputSwap::Set {
            swap_id: active.watch.generation,
            source,
        })
        .map_err(|_| "audio engine is unavailable for input admission".to_string())?;
    Ok(active)
}

fn clear_engine_input(
    engine_sender: &InputController,
    signal_state: &SignalState,
    generation: u64,
) -> Result<(), String> {
    signal_state.input_status.set_status(false, 0);
    engine_sender
        .send(InputSwap::Clear {
            swap_id: generation,
        })
        .map_err(|_| "audio engine is unavailable for input clearing".to_string())
}

fn start_input_stream(
    device: cpal::Device,
    config: StreamConfig,
    sample_format: SampleFormat,
    writer: InputWriter,
    on_error: impl Fn(cpal::Error) + Send + Sync + 'static,
) -> Result<Stream, String> {
    let on_error: Arc<dyn Fn(cpal::Error) + Send + Sync> = Arc::new(on_error);
    let stream = match sample_format {
        SampleFormat::F32 => build_input_stream::<f32>(device, config, writer, on_error),
        SampleFormat::I32 => build_input_stream::<i32>(device, config, writer, on_error),
        SampleFormat::I16 => build_input_stream::<i16>(device, config, writer, on_error),
        SampleFormat::I24 => build_input_stream::<cpal::I24>(device, config, writer, on_error),
        SampleFormat::U16 => build_input_stream::<u16>(device, config, writer, on_error),
        SampleFormat::U24 => build_input_stream::<cpal::U24>(device, config, writer, on_error),
        _ => Err("unsupported sample format for input stream".to_string()),
    }?;

    stream.play().map_err(|error| error.to_string())?;
    Ok(stream)
}

fn select_input_config(
    device: &cpal::Device,
    configuration: EngineConfiguration,
) -> Result<cpal::SupportedStreamConfig, String> {
    let default = device.default_input_config().ok();
    let preferred_rate = super::preferred_rate(default.as_ref(), configuration.sample_rate);
    let config = device
        .supported_input_configs()
        .ok()
        .and_then(|configs| {
            choose_input_config(configs, configuration.channel_count as u16, preferred_rate)
        })
        .or_else(|| default.filter(super::usable_default))
        .ok_or("The selected device offers no usable input format.")?;

    if config.channels() < configuration.channel_count as u16 {
        warn!(
            device_channels = config.channels(),
            engine_channels = configuration.channel_count,
            "Input device has fewer channels than the engine configuration"
        );
    }

    info!(
        sample_rate = config.sample_rate(),
        channels = config.channels(),
        engine_channels = configuration.channel_count,
        "Selected input config"
    );

    Ok(config)
}

fn choose_input_config(
    configs: impl IntoIterator<Item = cpal::SupportedStreamConfigRange>,
    channels: u16,
    rate: u32,
) -> Option<cpal::SupportedStreamConfig> {
    super::choose_stream_config(
        configs,
        channels..=crate::recording::buffer::MAX_CHANNELS as u16,
        rate,
    )
}

fn build_input_stream<T>(
    device: cpal::Device,
    config: StreamConfig,
    mut writer: InputWriter,
    on_error: Arc<dyn Fn(cpal::Error) + Send + Sync>,
) -> Result<Stream, String>
where
    T: Sample + SizedSample,
    f32: FromSample<T>,
{
    let error_callback = move |error| on_error(error);
    device
        .build_input_stream(
            config,
            move |data: &[T], _| writer.write(data),
            error_callback,
            None,
        )
        .map_err(|error| error.to_string())
}

fn retry_delay(attempt: u32) -> Duration {
    let exponent = attempt.saturating_sub(1).min(6);
    Duration::from_millis((250_u64 << exponent).min(10_000))
}

fn combine_errors(error: String, additional: Option<String>) -> String {
    additional.map_or(error.clone(), |additional| format!("{error}; {additional}"))
}

fn report_diagnostics(diagnostics: &InputDiagnostics, previous: &mut DiagnosticSnapshot) {
    let current = diagnostics.snapshot();
    let dropped_frames = current.dropped_frames.wrapping_sub(previous.dropped_frames);
    let partial_samples = current
        .partial_samples
        .wrapping_sub(previous.partial_samples);
    if dropped_frames > 0 || partial_samples > 0 {
        warn!(
            dropped_frames,
            partial_samples,
            total_stream_errors = current.stream_errors,
            "Input callback reported discarded audio"
        );
    }
    *previous = current;
}

fn set_input_starting(state: &Arc<Mutex<AudioIoState>>, device_id: &str, generation: u64) {
    if let Ok(mut state) = state.lock() {
        state.selected_input_device_id = Some(device_id.to_string());
        state.input_status = AudioDeviceStatus::Starting;
        state.input_error = None;
        state.input_retry_attempt = 0;
        state.input_generation = generation;
        state.input_sample_rate = None;
        state.input_channels = None;
        state.input_resampling_active = false;
    }
}

fn set_input_running(
    state: &Arc<Mutex<AudioIoState>>,
    device_id: &str,
    generation: u64,
    format: InputFormat,
    engine_sample_rate: u32,
    recovered: bool,
) {
    if let Ok(mut state) = state.lock() {
        state.selected_input_device_id = Some(device_id.to_string());
        state.input_status = AudioDeviceStatus::Running;
        state.input_error = None;
        state.input_retry_attempt = 0;
        state.input_generation = generation;
        state.input_sample_rate = Some(format.sample_rate);
        state.input_channels = Some(format.channels);
        state.input_resampling_active = format.sample_rate != engine_sample_rate;
        if recovered {
            state.input_last_recovered_at_epoch_ms = Some(now_epoch_ms());
        }
    }
}

fn set_input_recovering(
    state: &Arc<Mutex<AudioIoState>>,
    device_id: &str,
    generation: u64,
    attempt: u32,
    error: &str,
) {
    if let Ok(mut state) = state.lock() {
        state.selected_input_device_id = Some(device_id.to_string());
        state.input_status = AudioDeviceStatus::Recovering;
        state.input_error = Some(error.to_string());
        state.input_retry_attempt = attempt;
        state.input_generation = generation;
        state.input_sample_rate = None;
        state.input_channels = None;
        state.input_resampling_active = false;
    }
}

fn set_input_stopped(state: &Arc<Mutex<AudioIoState>>, generation: u64) {
    if let Ok(mut state) = state.lock() {
        state.selected_input_device_id = None;
        state.input_status = AudioDeviceStatus::Stopped;
        state.input_error = None;
        state.input_retry_attempt = 0;
        state.input_generation = generation;
        state.input_sample_rate = None;
        state.input_channels = None;
        state.input_resampling_active = false;
    }
}

fn now_epoch_ms() -> u64 {
    SystemTime::now()
        .duration_since(UNIX_EPOCH)
        .map(|duration| duration.as_millis() as u64)
        .unwrap_or(0)
}

pub fn list_input_devices() -> Result<Vec<InputDeviceInfo>, String> {
    let host = cpal::default_host();
    let default_id = host
        .default_input_device()
        .and_then(|device| device.id().ok())
        .map(|id| id.to_string());

    let devices = host
        .input_devices()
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
            Some(InputDeviceInfo {
                id,
                name,
                is_default,
            })
        })
        .collect();

    Ok(devices)
}

#[cfg(test)]
mod tests {
    use std::sync::atomic::{AtomicU64, Ordering};
    use std::sync::{Arc, Mutex};
    use std::time::Duration;

    use mxyzptlk_audio_engine::io::live_input_tap;
    use mxyzptlk_audio_engine::{EngineConfiguration, InputFormat, SignalState};

    use super::{
        retry_delay, spawn_input_manager, AudioIoState, CallbackToken, InputDiagnostics,
        InputWatch, InputWriter, ManagerContext, INPUT_LOST, MANAGER_POLL_INTERVAL,
    };

    const TEST_UID: &str = "coreaudio:simulated-card";
    const TEST_FORMAT: InputFormat = InputFormat {
        sample_rate: 48_000,
        channels: 2,
    };

    fn simulated_manager() -> (ManagerContext, mxyzptlk_audio_engine::InputReceiver) {
        let configuration = EngineConfiguration {
            sample_rate: 48_000,
            block_size: 64,
            channel_count: 2,
            bus_count: 1,
        };
        let (engine_sender, receiver) = mxyzptlk_audio_engine::input_swap_channel(configuration);
        let context = ManagerContext {
            engine_sender,
            configuration,
            audio_io_state: Arc::new(Mutex::new(AudioIoState::new(48_000))),
            signal_state: SignalState::new(2, 1),
            diagnostics: Arc::default(),
            active_generation: Arc::new(AtomicU64::new(7)),
            failed_generation: Arc::default(),
            record_buffer: Arc::new(crate::recording::buffer::RecordBuffer::new(4)),
        };
        super::set_input_running(
            &context.audio_io_state,
            TEST_UID,
            7,
            InputFormat {
                sample_rate: 48_000,
                channels: 2,
            },
            48_000,
            false,
        );
        (context, receiver)
    }

    fn observe_short_gap(context: &ManagerContext, watch: &mut InputWatch) {
        for _ in 0..29 {
            let now = watch.last_poll + MANAGER_POLL_INTERVAL;
            assert!(context.poll_input(watch, now).is_none());
        }
    }

    #[test]
    fn silent_frames_keep_input_alive_without_program_or_recording() {
        let (context, _receiver) = simulated_manager();
        let (sink, source) = live_input_tap(
            InputFormat {
                sample_rate: 48_000,
                channels: 2,
            },
            4,
            context.diagnostics.live.clone(),
        );
        let mut writer = InputWriter::new(
            sink,
            48_000,
            CallbackToken {
                generation: 7,
                active_generation: context.active_generation.clone(),
            },
            context.diagnostics.clone(),
            context.record_buffer.clone(),
        );
        let mut watch = InputWatch::new(TEST_UID, 7, writer.completed_frames.clone(), TEST_FORMAT);
        for _ in 0..80 {
            let now = watch.last_poll + MANAGER_POLL_INTERVAL;
            writer.write(&[0.0_f32; 128]);
            assert!(context.poll_input(&mut watch, now).is_none());
        }
        writer.write::<f32>(&[]);
        context.active_generation.store(8, Ordering::Release);
        writer.write(&[1.0_f32; 128]);
        assert_eq!(watch.completed_frames.load(Ordering::Relaxed), 80 * 64);
        assert_eq!(context.diagnostics.counters(), (0, 0, 0));
        assert_eq!(source.buffered_frames(), 0);
    }

    #[test]
    fn no_first_callback_requires_continuous_manager_observations_even_after_sleep() {
        let (context, _receiver) = simulated_manager();
        let mut watch = InputWatch::new(TEST_UID, 7, Arc::default(), TEST_FORMAT);
        context.record_buffer.begin(2, 48_000);
        observe_short_gap(&context, &mut watch);
        let wake = watch.last_poll + Duration::from_secs(3600);
        assert!(context.poll_input(&mut watch, wake).is_none());
        observe_short_gap(&context, &mut watch);
        assert!(context.record_buffer.active());
        let now = watch.last_poll + MANAGER_POLL_INTERVAL;
        let retry = context.poll_input(&mut watch, now).unwrap();
        assert_eq!(retry.device_id, TEST_UID);
        assert_eq!(retry.generation, 8);
        assert_eq!(retry.attempt, 1);
        assert_eq!(retry.deadline, now + retry_delay(1));
        assert_eq!(context.active_generation.load(Ordering::Acquire), 0);
        assert!(!context.record_buffer.active());
        assert_eq!(context.record_buffer.error(), INPUT_LOST);
        let audio = context.audio_io_state.lock().unwrap();
        assert_eq!(audio.input_status, super::AudioDeviceStatus::Recovering);
        assert_eq!(audio.selected_input_device_id.as_deref(), Some(TEST_UID));
        assert!(audio
            .input_error
            .as_ref()
            .unwrap()
            .contains("No input frames"));
        assert_eq!(audio.input_generation, retry.generation);
        assert_eq!(context.diagnostics.counters(), (0, 0, 1));
    }

    #[test]
    fn a_reopened_stream_ignores_old_progress_and_keeps_backoff_until_audio_flows() {
        let (context, _receiver) = simulated_manager();
        let mut old = InputWatch::new(TEST_UID, 7, Arc::default(), TEST_FORMAT);
        observe_short_gap(&context, &mut old);
        old.completed_frames.store(128, Ordering::Relaxed);
        let now = old.last_poll + MANAGER_POLL_INTERVAL;
        assert!(context.poll_input(&mut old, now).is_none());
        observe_short_gap(&context, &mut old);
        let now = old.last_poll + MANAGER_POLL_INTERVAL;
        let retry = context.poll_input(&mut old, now).unwrap();
        assert_eq!(context.record_buffer.error(), 0);
        context
            .active_generation
            .store(retry.generation, Ordering::Release);
        context.record_buffer.begin(2, 48_000);
        assert!(context
            .poll_input(&mut old, now + MANAGER_POLL_INTERVAL)
            .is_none());
        assert!(context.record_buffer.active());

        let mut reopened = InputWatch::new(TEST_UID, retry.generation, Arc::default(), TEST_FORMAT);
        reopened.retry_attempt = retry.attempt;
        observe_short_gap(&context, &mut reopened);
        {
            let audio = context.audio_io_state.lock().unwrap();
            assert_eq!(audio.input_status, super::AudioDeviceStatus::Recovering);
            assert!(audio.input_last_recovered_at_epoch_ms.is_none());
        }
        old.completed_frames.fetch_add(128, Ordering::Relaxed);
        assert!(context.record_buffer.active());
        let now = reopened.last_poll + MANAGER_POLL_INTERVAL;
        let next = context.poll_input(&mut reopened, now).unwrap();
        assert_eq!(next.attempt, 2);
        assert_eq!(next.device_id, TEST_UID);
        assert_eq!(context.record_buffer.error(), INPUT_LOST);
        assert_eq!(context.diagnostics.counters(), (0, 0, 2));

        // Explicit CPAL errors still bypass the observation window. The
        // error callback itself increments the counter on that path.
        let mut healthy = InputWatch::new(TEST_UID, next.generation, Arc::default(), TEST_FORMAT);
        healthy.retry_attempt = next.attempt;
        context
            .active_generation
            .store(next.generation, Ordering::Release);
        healthy.completed_frames.store(1, Ordering::Relaxed);
        context.failed_generation.store(7, Ordering::Release);
        let now = healthy.last_poll;
        assert!(context.poll_input(&mut healthy, now).is_none());
        {
            let audio = context.audio_io_state.lock().unwrap();
            assert_eq!(audio.input_status, super::AudioDeviceStatus::Running);
            assert!(audio.input_last_recovered_at_epoch_ms.is_some());
            assert!(audio.input_error.is_none());
            assert_eq!(audio.input_retry_attempt, 0);
            assert_eq!(audio.input_channels, Some(2));
            assert_eq!(audio.input_sample_rate, Some(48_000));
        }
        assert_eq!(healthy.next_attempt(healthy.format.sample_rate), 3);
        healthy.completed_frames.store(48_000, Ordering::Relaxed);
        context
            .failed_generation
            .store(next.generation, Ordering::Release);
        assert_eq!(context.poll_input(&mut healthy, now).unwrap().attempt, 1);
        assert_eq!(context.diagnostics.counters(), (0, 0, 2));
    }

    #[test]
    fn callback_rejects_stale_generations_and_counts_discarded_audio() {
        let format = InputFormat {
            sample_rate: 1_000,
            channels: 2,
        };
        let (sink, mut source) = live_input_tap(format, 1, Default::default());
        assert!(source.resume_live());
        let active_generation = Arc::new(AtomicU64::new(7));
        let diagnostics = Arc::new(InputDiagnostics::default());
        let token = CallbackToken {
            generation: 7,
            active_generation: active_generation.clone(),
        };
        let mut writer = InputWriter::new(
            sink,
            format.sample_rate,
            token,
            diagnostics.clone(),
            Arc::new(crate::recording::buffer::RecordBuffer::new(4)),
        );

        writer.write(&[1.0_f32, -1.0, 0.5]);
        writer.write(&[0.25_f32, -0.25]);
        let (dropped_frames, partial_samples, stream_errors) = diagnostics.counters();
        assert_eq!(dropped_frames, 1);
        assert_eq!(partial_samples, 1);
        assert_eq!(stream_errors, 0);

        active_generation.store(8, Ordering::Release);
        writer.write(&[0.75_f32, -0.75]);
        assert_eq!(diagnostics.counters(), (1, 1, 0));

        let mut frame = [0.0; 2];
        assert!(source.pop_frame(&mut frame));
        assert_eq!(frame, [0.0, -0.0]);
        assert!(!source.pop_frame(&mut frame));
    }

    #[test]
    fn input_before_program_never_fills_the_live_fifo_or_interrupts_raw_capture() {
        let format = InputFormat {
            sample_rate: 48_000,
            channels: 2,
        };
        let diagnostics = Arc::new(InputDiagnostics::default());
        let record = Arc::new(crate::recording::buffer::RecordBuffer::new(8));
        let (sink, mut source) = live_input_tap(format, 8, diagnostics.live.clone());
        let mut writer = InputWriter::new(
            sink,
            format.sample_rate,
            CallbackToken {
                generation: 1,
                active_generation: Arc::new(AtomicU64::new(1)),
            },
            diagnostics.clone(),
            record.clone(),
        );

        // More than 20 seconds of input with Program intentionally disarmed.
        for _ in 0..4_000 {
            writer.write(&[0.7_f32; 512]);
        }
        record.begin(2, 48_000);
        writer.write(&[0.8_f32, -0.8, 0.6, -0.6]);
        assert_eq!(source.buffered_frames(), 0);
        assert_eq!(diagnostics.counters(), (0, 0, 0));
        assert!(source.resume_live());
        writer.write(&[0.5_f32, -0.5, 0.25, -0.25]);
        let mut raw = [0.0; 8];
        assert_eq!(record.read(&mut raw, 2), 4);
        assert_eq!(raw, [0.8, -0.8, 0.6, -0.6, 0.5, -0.5, 0.25, -0.25]);
        assert!(record.active());
        assert_eq!(source.buffered_frames(), 2);
        let mut first = [1.0; 2];
        assert!(source.pop_frame(&mut first));
        assert_eq!(first, [0.0, -0.0]); // recovery fade starts on fresh audio
    }

    #[test]
    fn input_selection_keeps_channels_before_matching_rate() {
        use cpal::{SampleFormat::*, SupportedBufferSize, SupportedStreamConfigRange as Range};
        let range = |n, lo, hi, format| Range::new(n, lo, hi, SupportedBufferSize::Unknown, format);
        let configs = [
            range(32, 48_000, 48_000, F64), // no callback for f64
            range(2, 48_000, 48_000, F32),
            range(128, 48_000, 48_000, F32), // cannot capture all 128 as raw tracks
            range(32, 44_100, 44_100, I32),
        ];
        let chosen = super::choose_input_config(configs, 32, 48_000).unwrap();
        assert_eq!(
            (
                chosen.channels(),
                chosen.sample_rate(),
                chosen.sample_format()
            ),
            (32, 44_100, I32)
        );
        let chosen = super::choose_input_config(
            [
                range(32, 44_100, 96_000, I16),
                range(32, 44_100, 96_000, F32),
            ],
            32,
            48_000,
        )
        .unwrap();
        assert_eq!(
            (chosen.sample_rate(), chosen.sample_format()),
            (48_000, F32)
        );
    }

    #[test]
    fn retry_backoff_is_capped() {
        assert_eq!(retry_delay(1), Duration::from_millis(250));
        assert_eq!(retry_delay(2), Duration::from_millis(500));
        assert_eq!(retry_delay(100), Duration::from_secs(10));
    }

    #[test]
    fn recording_captures_raw_input_even_when_the_engine_queue_is_full() {
        let format = InputFormat {
            sample_rate: 48_000,
            channels: 2,
        };
        let (sink, mut source) = live_input_tap(format, 1, Default::default());
        assert!(source.resume_live());
        let active_generation = Arc::new(AtomicU64::new(7));
        let diagnostics = Arc::new(InputDiagnostics::default());
        let record = Arc::new(crate::recording::buffer::RecordBuffer::new(4));
        record.begin(2, 48_000);
        let token = CallbackToken {
            generation: 7,
            active_generation: active_generation.clone(),
        };
        let mut writer = InputWriter::new(sink, 48_000, token, diagnostics.clone(), record.clone());
        writer.write(&[1.0_f32, -1.0, 0.25, -0.25]);
        let mut captured = [0.0; 4];
        assert_eq!(record.read(&mut captured, 2), 2);
        assert_eq!(captured, [1.0, -1.0, 0.25, -0.25]);
        let mut faded = [0.0; 2];
        assert!(source.pop_frame(&mut faded));
        assert_eq!(faded, [0.0, -0.0]);
        assert_eq!(diagnostics.counters().0, 1);
        active_generation.store(8, Ordering::Release);
        writer.write(&[0.5_f32, -0.5]);
        assert_eq!(record.read(&mut captured, 2), 0);
    }

    #[test]
    fn malformed_input_stops_recording_instead_of_splicing_its_timeline() {
        let (sink, _) = live_input_tap(
            InputFormat {
                sample_rate: 48_000,
                channels: 2,
            },
            4,
            Default::default(),
        );
        let record = Arc::new(crate::recording::buffer::RecordBuffer::new(4));
        record.begin(2, 48_000);
        let token = CallbackToken {
            generation: 1,
            active_generation: Arc::new(AtomicU64::new(1)),
        };
        let mut writer = InputWriter::new(
            sink,
            48_000,
            token,
            Arc::new(InputDiagnostics::default()),
            record.clone(),
        );
        writer.write(&[0.5_f32, -0.5, 0.25]);
        assert!(!record.active());
        assert_eq!(record.error(), crate::recording::buffer::INPUT_LOST);
        let mut frame = [0.0; 2];
        assert_eq!(record.read(&mut frame, 2), 1);
        assert_eq!(frame, [0.5, -0.5]);
    }

    #[test]
    fn manager_shutdown_releases_runtime_state() {
        let configuration = EngineConfiguration {
            sample_rate: 48_000,
            block_size: 64,
            channel_count: 2,
            bus_count: 1,
        };
        let (engine_sender, _engine_receiver) =
            mxyzptlk_audio_engine::input_swap_channel(configuration);
        let state = Arc::new(Mutex::new(AudioIoState::new(configuration.sample_rate)));
        let state_weak = Arc::downgrade(&state);
        let signal_state = SignalState::new(2, 1);
        let diagnostics = Arc::new(InputDiagnostics::default());
        let manager = spawn_input_manager(
            engine_sender,
            configuration,
            state.clone(),
            signal_state,
            diagnostics,
            Arc::new(crate::recording::buffer::RecordBuffer::new(4)),
        );

        drop(state);
        drop(manager);
        assert!(state_weak.upgrade().is_none());
    }

    #[test]
    fn unavailable_exact_device_recovers_until_explicitly_cleared() {
        let configuration = EngineConfiguration {
            sample_rate: 48_000,
            block_size: 64,
            channel_count: 2,
            bus_count: 1,
        };
        let (engine_sender, _engine_receiver) =
            mxyzptlk_audio_engine::input_swap_channel(configuration);
        let state = Arc::new(Mutex::new(AudioIoState::new(configuration.sample_rate)));
        let signal_state = SignalState::new(2, 1);
        let diagnostics = Arc::new(InputDiagnostics::default());
        let manager = spawn_input_manager(
            engine_sender,
            configuration,
            state.clone(),
            signal_state,
            diagnostics,
            Arc::new(crate::recording::buffer::RecordBuffer::new(4)),
        );
        let missing_id = "mxyzptlk-test-device-that-does-not-exist".to_string();

        assert!(manager.select_device(missing_id.clone()).is_err());
        {
            let state = state.lock().expect("audio state lock");
            assert_eq!(state.selected_input_device_id, Some(missing_id));
            assert_eq!(state.input_status, super::AudioDeviceStatus::Recovering);
            assert_eq!(state.input_retry_attempt, 1);
            assert_eq!(state.input_generation, 1);
        }

        manager.clear_device().expect("clear input");
        let state = state.lock().expect("audio state lock");
        assert_eq!(state.selected_input_device_id, None);
        assert_eq!(state.input_status, super::AudioDeviceStatus::Stopped);
        assert_eq!(state.input_generation, 2);
    }
}
