use std::sync::atomic::{AtomicBool, AtomicU32, AtomicU64, AtomicUsize, Ordering};
use std::sync::mpsc::{channel, Receiver, RecvTimeoutError, Sender};
use std::sync::{Arc, Mutex};
use std::thread::{self, JoinHandle};
use std::time::{Duration, Instant, SystemTime, UNIX_EPOCH};

use cpal::traits::{DeviceTrait, HostTrait, StreamTrait};
use cpal::{
    FromSample, Sample, SampleFormat, SizedSample, Stream, StreamConfig, SupportedStreamConfig,
    SupportedStreamConfigRange,
};
use serde::Serialize;
use tracing::{info, warn};

use mxyzptlk_audio_engine::{Engine, FrameResampler};

use super::{format_rank, AudioDeviceStatus, AudioIoState};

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

pub struct OutputStream {
    _stream: Stream,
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
    dropped_frames: AtomicU64,
    underflow_frames: AtomicU64,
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
            dropped_frames: AtomicU64::new(0),
            underflow_frames: AtomicU64::new(0),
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
        self.generation.fetch_add(1, Ordering::AcqRel);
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

pub struct OutputManager {
    sender: Sender<OutputCommand>,
    thread: Option<JoinHandle<()>>,
}

enum OutputCommand {
    Select {
        device_id: String,
        reply: Sender<Result<(), String>>,
    },
    Clear {
        reply: Sender<()>,
    },
    StreamFailed {
        generation: u64,
        error: String,
    },
    Shutdown,
}

struct ActiveOutput {
    device_id: String,
    generation: u64,
    _stream: OutputStream,
}

struct RetryState {
    device_id: String,
    generation: u64,
    attempt: u32,
    deadline: Instant,
}

impl OutputManager {
    pub fn select_device(&self, device_id: String) -> Result<(), String> {
        let (reply, receiver) = channel();
        self.sender
            .send(OutputCommand::Select { device_id, reply })
            .map_err(|_| "output manager is unavailable".to_string())?;
        receiver
            .recv()
            .map_err(|_| "output manager stopped before replying".to_string())?
    }

    pub fn clear_device(&self) -> Result<(), String> {
        let (reply, receiver) = channel();
        self.sender
            .send(OutputCommand::Clear { reply })
            .map_err(|_| "output manager is unavailable".to_string())?;
        receiver
            .recv()
            .map_err(|_| "output manager stopped before replying".to_string())
    }
}

impl Drop for OutputManager {
    fn drop(&mut self) {
        let _ = self.sender.send(OutputCommand::Shutdown);
        if let Some(thread) = self.thread.take() {
            if thread.thread().id() != thread::current().id() {
                let _ = thread.join();
            }
        }
    }
}

pub fn spawn_output_manager(
    engine: Arc<Mutex<Engine>>,
    engine_sample_rate: u32,
    audio_io_state: Arc<Mutex<AudioIoState>>,
    monitor_bridge: Arc<MonitorBridge>,
) -> OutputManager {
    let (sender, receiver) = channel();
    let error_sender = sender.clone();
    let active_generation = Arc::new(AtomicU64::new(0));
    let thread = thread::Builder::new()
        .name("mxyzptlk-output-manager".to_string())
        .spawn(move || {
            run_output_manager(
                receiver,
                error_sender,
                engine,
                engine_sample_rate,
                audio_io_state,
                monitor_bridge,
                active_generation,
            );
        })
        .expect("failed to start output manager");

    OutputManager {
        sender,
        thread: Some(thread),
    }
}

fn run_output_manager(
    receiver: Receiver<OutputCommand>,
    sender: Sender<OutputCommand>,
    engine: Arc<Mutex<Engine>>,
    engine_sample_rate: u32,
    audio_io_state: Arc<Mutex<AudioIoState>>,
    monitor_bridge: Arc<MonitorBridge>,
    active_generation: Arc<AtomicU64>,
) {
    let mut generation = 0_u64;
    let mut active: Option<ActiveOutput> = None;
    let mut retry: Option<RetryState> = None;

    loop {
        let command = if let Some(pending) = retry.as_ref() {
            let wait = pending.deadline.saturating_duration_since(Instant::now());
            match receiver.recv_timeout(wait) {
                Ok(command) => Some(command),
                Err(RecvTimeoutError::Timeout) => None,
                Err(RecvTimeoutError::Disconnected) => break,
            }
        } else {
            match receiver.recv() {
                Ok(command) => Some(command),
                Err(_) => break,
            }
        };

        if let Some(command) = command {
            match command {
                OutputCommand::Select { device_id, reply } => {
                    generation = generation.wrapping_add(1).max(1);
                    retry = None;
                    active_generation.store(generation, Ordering::Release);

                    // The old callback must be fully retired before a new callback can
                    // consume engine frames.
                    drop(active.take());
                    monitor_bridge.invalidate();
                    set_output_starting(&audio_io_state, &device_id, generation);

                    match open_output(
                        &device_id,
                        generation,
                        &sender,
                        engine.clone(),
                        engine_sample_rate,
                        monitor_bridge.clone(),
                        active_generation.clone(),
                    ) {
                        Ok((stream, sample_rate)) => {
                            set_output_running(
                                &audio_io_state,
                                &device_id,
                                generation,
                                sample_rate,
                                engine_sample_rate,
                                false,
                            );
                            active = Some(ActiveOutput {
                                device_id,
                                generation,
                                _stream: stream,
                            });
                            let _ = reply.send(Ok(()));
                        }
                        Err(error) => {
                            let attempt = 1;
                            warn!(%device_id, %error, attempt, "Failed to start selected output; retrying exact device");
                            set_output_recovering(
                                &audio_io_state,
                                &device_id,
                                generation,
                                attempt,
                                &error,
                            );
                            retry = Some(RetryState {
                                device_id,
                                generation,
                                attempt,
                                deadline: Instant::now() + retry_delay(attempt),
                            });
                            let _ = reply.send(Err(error));
                        }
                    }
                }
                OutputCommand::Clear { reply } => {
                    generation = generation.wrapping_add(1).max(1);
                    retry = None;
                    active_generation.store(0, Ordering::Release);
                    monitor_bridge.invalidate();
                    // Dropping the stream here retires the sole engine consumer
                    // before the synchronous clear command returns.
                    drop(active.take());
                    set_output_stopped(&audio_io_state, generation);
                    let _ = reply.send(());
                }
                OutputCommand::StreamFailed {
                    generation: failed_generation,
                    error,
                } => {
                    let is_current = active
                        .as_ref()
                        .map(|output| output.generation == failed_generation)
                        .unwrap_or(false);
                    if !is_current {
                        continue;
                    }

                    let Some(failed) = active.take() else {
                        continue;
                    };
                    active_generation.store(0, Ordering::Release);
                    monitor_bridge.invalidate();
                    let attempt = 1;
                    warn!(
                        device_id = %failed.device_id,
                        generation = failed_generation,
                        %error,
                        "Output stream failed; retrying exact device"
                    );
                    set_output_recovering(
                        &audio_io_state,
                        &failed.device_id,
                        failed_generation,
                        attempt,
                        &error,
                    );
                    retry = Some(RetryState {
                        device_id: failed.device_id,
                        generation: failed_generation,
                        attempt,
                        deadline: Instant::now() + retry_delay(attempt),
                    });
                }
                OutputCommand::Shutdown => {
                    active_generation.store(0, Ordering::Release);
                    break;
                }
            }
            continue;
        }

        let Some(mut pending) = retry.take() else {
            continue;
        };
        if pending.generation != generation {
            continue;
        }
        active_generation.store(pending.generation, Ordering::Release);

        match open_output(
            &pending.device_id,
            pending.generation,
            &sender,
            engine.clone(),
            engine_sample_rate,
            monitor_bridge.clone(),
            active_generation.clone(),
        ) {
            Ok((stream, sample_rate)) => {
                info!(
                    device_id = %pending.device_id,
                    generation = pending.generation,
                    attempts = pending.attempt,
                    "Output device recovered"
                );
                set_output_running(
                    &audio_io_state,
                    &pending.device_id,
                    pending.generation,
                    sample_rate,
                    engine_sample_rate,
                    true,
                );
                active = Some(ActiveOutput {
                    device_id: pending.device_id,
                    generation: pending.generation,
                    _stream: stream,
                });
            }
            Err(error) => {
                pending.attempt = pending.attempt.saturating_add(1);
                warn!(
                    device_id = %pending.device_id,
                    generation = pending.generation,
                    attempt = pending.attempt,
                    %error,
                    "Output recovery attempt failed"
                );
                set_output_recovering(
                    &audio_io_state,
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
    monitor_bridge.invalidate();
}

fn open_output(
    device_id: &str,
    generation: u64,
    sender: &Sender<OutputCommand>,
    engine: Arc<Mutex<Engine>>,
    engine_sample_rate: u32,
    monitor_bridge: Arc<MonitorBridge>,
    active_generation: Arc<AtomicU64>,
) -> Result<(OutputStream, u32), String> {
    let setup = select_output_setup(device_id, engine_sample_rate)?;
    let sample_rate = setup.sample_rate;
    let error_sender = sender.clone();
    let stream = start_output(
        engine,
        setup,
        engine_sample_rate,
        monitor_bridge,
        CallbackToken {
            generation,
            active_generation,
        },
        move |error| {
            let _ = error_sender.send(OutputCommand::StreamFailed { generation, error });
        },
    )?;
    Ok((stream, sample_rate))
}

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
        state.output_resampling_active = false;
    }
}

fn set_output_running(
    state: &Arc<Mutex<AudioIoState>>,
    device_id: &str,
    generation: u64,
    sample_rate: u32,
    engine_sample_rate: u32,
    recovered: bool,
) {
    if let Ok(mut state) = state.lock() {
        state.selected_output_device_id = Some(device_id.to_string());
        state.output_status = AudioDeviceStatus::Running;
        state.output_error = None;
        state.output_retry_attempt = 0;
        state.output_generation = generation;
        state.output_sample_rate = Some(sample_rate);
        state.output_resampling_active = sample_rate != engine_sample_rate;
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
        state.selected_output_device_id = Some(device_id.to_string());
        state.output_status = AudioDeviceStatus::Recovering;
        state.output_error = Some(error.to_string());
        state.output_retry_attempt = attempt;
        state.output_generation = generation;
        state.output_sample_rate = None;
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
        state.output_resampling_active = false;
    }
}

fn now_epoch_ms() -> u64 {
    SystemTime::now()
        .duration_since(UNIX_EPOCH)
        .map(|duration| duration.as_millis() as u64)
        .unwrap_or(0)
}

pub struct MonitorOutputManager {
    sender: Sender<MonitorCommand>,
    thread: Option<JoinHandle<()>>,
}

enum MonitorCommand {
    Select {
        device_id: String,
        reply: Sender<Result<(), String>>,
    },
    Clear {
        reply: Sender<()>,
    },
    StreamFailed {
        generation: u64,
        error: String,
    },
    Shutdown,
}

struct ActiveMonitor {
    device_id: String,
    generation: u64,
    _stream: OutputStream,
}

impl MonitorOutputManager {
    pub fn select_device(&self, device_id: String) -> Result<(), String> {
        let (reply, receiver) = channel();
        self.sender
            .send(MonitorCommand::Select { device_id, reply })
            .map_err(|_| "monitor output manager is unavailable".to_string())?;
        receiver
            .recv()
            .map_err(|_| "monitor output manager stopped before replying".to_string())?
    }

    pub fn clear_device(&self) -> Result<(), String> {
        let (reply, receiver) = channel();
        self.sender
            .send(MonitorCommand::Clear { reply })
            .map_err(|_| "monitor output manager is unavailable".to_string())?;
        receiver
            .recv()
            .map_err(|_| "monitor output manager stopped before replying".to_string())
    }
}

impl Drop for MonitorOutputManager {
    fn drop(&mut self) {
        let _ = self.sender.send(MonitorCommand::Shutdown);
        if let Some(thread) = self.thread.take() {
            if thread.thread().id() != thread::current().id() {
                let _ = thread.join();
            }
        }
    }
}

pub fn spawn_monitor_output_manager(
    engine_sample_rate: u32,
    audio_io_state: Arc<Mutex<AudioIoState>>,
    monitor_bridge: Arc<MonitorBridge>,
) -> MonitorOutputManager {
    let (sender, receiver) = channel();
    let error_sender = sender.clone();
    let active_generation = Arc::new(AtomicU64::new(0));
    let thread = thread::Builder::new()
        .name("mxyzptlk-monitor-output-manager".to_string())
        .spawn(move || {
            run_monitor_output_manager(
                receiver,
                error_sender,
                engine_sample_rate,
                audio_io_state,
                monitor_bridge,
                active_generation,
            );
        })
        .expect("failed to start monitor output manager");

    MonitorOutputManager {
        sender,
        thread: Some(thread),
    }
}

fn run_monitor_output_manager(
    receiver: Receiver<MonitorCommand>,
    sender: Sender<MonitorCommand>,
    engine_sample_rate: u32,
    audio_io_state: Arc<Mutex<AudioIoState>>,
    monitor_bridge: Arc<MonitorBridge>,
    active_generation: Arc<AtomicU64>,
) {
    let mut generation = 0_u64;
    let mut active: Option<ActiveMonitor> = None;
    let mut retry: Option<RetryState> = None;

    loop {
        let command = if let Some(pending) = retry.as_ref() {
            let wait = pending.deadline.saturating_duration_since(Instant::now());
            match receiver.recv_timeout(wait) {
                Ok(command) => Some(command),
                Err(RecvTimeoutError::Timeout) => None,
                Err(RecvTimeoutError::Disconnected) => break,
            }
        } else {
            match receiver.recv() {
                Ok(command) => Some(command),
                Err(_) => break,
            }
        };

        if let Some(command) = command {
            match command {
                MonitorCommand::Select { device_id, reply } => {
                    generation = generation.wrapping_add(1).max(1);
                    retry = None;
                    active_generation.store(generation, Ordering::Release);
                    monitor_bridge.set_enabled(false);
                    drop(active.take());
                    set_monitor_starting(&audio_io_state, &device_id, generation);

                    match open_monitor_output(
                        &device_id,
                        generation,
                        &sender,
                        engine_sample_rate,
                        monitor_bridge.clone(),
                        active_generation.clone(),
                    ) {
                        Ok((stream, sample_rate)) => {
                            monitor_bridge.set_enabled(true);
                            set_monitor_running(
                                &audio_io_state,
                                &device_id,
                                generation,
                                sample_rate,
                                engine_sample_rate,
                                false,
                            );
                            active = Some(ActiveMonitor {
                                device_id,
                                generation,
                                _stream: stream,
                            });
                            let _ = reply.send(Ok(()));
                        }
                        Err(error) => {
                            let attempt = 1;
                            warn!(%device_id, %error, attempt, "Failed to start monitor output; retrying exact device");
                            set_monitor_recovering(
                                &audio_io_state,
                                &device_id,
                                generation,
                                attempt,
                                &error,
                            );
                            retry = Some(RetryState {
                                device_id,
                                generation,
                                attempt,
                                deadline: Instant::now() + retry_delay(attempt),
                            });
                            let _ = reply.send(Err(error));
                        }
                    }
                }
                MonitorCommand::Clear { reply } => {
                    generation = generation.wrapping_add(1).max(1);
                    retry = None;
                    active_generation.store(0, Ordering::Release);
                    monitor_bridge.set_enabled(false);
                    drop(active.take());
                    set_monitor_stopped(&audio_io_state, generation);
                    let _ = reply.send(());
                }
                MonitorCommand::StreamFailed {
                    generation: failed_generation,
                    error,
                } => {
                    let is_current = active
                        .as_ref()
                        .map(|output| output.generation == failed_generation)
                        .unwrap_or(false);
                    if !is_current {
                        continue;
                    }

                    let Some(failed) = active.take() else {
                        continue;
                    };
                    active_generation.store(0, Ordering::Release);
                    monitor_bridge.set_enabled(false);
                    let attempt = 1;
                    warn!(
                        device_id = %failed.device_id,
                        generation = failed_generation,
                        %error,
                        "Monitor output failed; program output remains active"
                    );
                    set_monitor_recovering(
                        &audio_io_state,
                        &failed.device_id,
                        failed_generation,
                        attempt,
                        &error,
                    );
                    retry = Some(RetryState {
                        device_id: failed.device_id,
                        generation: failed_generation,
                        attempt,
                        deadline: Instant::now() + retry_delay(attempt),
                    });
                }
                MonitorCommand::Shutdown => {
                    active_generation.store(0, Ordering::Release);
                    monitor_bridge.set_enabled(false);
                    break;
                }
            }
            continue;
        }

        let Some(mut pending) = retry.take() else {
            continue;
        };
        if pending.generation != generation {
            continue;
        }
        active_generation.store(pending.generation, Ordering::Release);

        match open_monitor_output(
            &pending.device_id,
            pending.generation,
            &sender,
            engine_sample_rate,
            monitor_bridge.clone(),
            active_generation.clone(),
        ) {
            Ok((stream, sample_rate)) => {
                monitor_bridge.set_enabled(true);
                info!(
                    device_id = %pending.device_id,
                    generation = pending.generation,
                    attempts = pending.attempt,
                    "Monitor output recovered"
                );
                set_monitor_running(
                    &audio_io_state,
                    &pending.device_id,
                    pending.generation,
                    sample_rate,
                    engine_sample_rate,
                    true,
                );
                active = Some(ActiveMonitor {
                    device_id: pending.device_id,
                    generation: pending.generation,
                    _stream: stream,
                });
            }
            Err(error) => {
                pending.attempt = pending.attempt.saturating_add(1);
                set_monitor_recovering(
                    &audio_io_state,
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
    monitor_bridge.set_enabled(false);
}

fn open_monitor_output(
    device_id: &str,
    generation: u64,
    sender: &Sender<MonitorCommand>,
    engine_sample_rate: u32,
    monitor_bridge: Arc<MonitorBridge>,
    active_generation: Arc<AtomicU64>,
) -> Result<(OutputStream, u32), String> {
    let setup = select_output_setup(device_id, engine_sample_rate)?;
    let sample_rate = setup.sample_rate;
    let error_sender = sender.clone();
    let stream = start_monitor_output(
        setup,
        engine_sample_rate,
        monitor_bridge,
        CallbackToken {
            generation,
            active_generation,
        },
        move |error| {
            let _ = error_sender.send(MonitorCommand::StreamFailed { generation, error });
        },
    )?;
    Ok((stream, sample_rate))
}

fn set_monitor_starting(state: &Arc<Mutex<AudioIoState>>, device_id: &str, generation: u64) {
    if let Ok(mut state) = state.lock() {
        state.selected_monitor_device_id = Some(device_id.to_string());
        state.monitor_status = AudioDeviceStatus::Starting;
        state.monitor_error = None;
        state.monitor_retry_attempt = 0;
        state.monitor_generation = generation;
        state.monitor_sample_rate = None;
        state.monitor_resampling_active = false;
    }
}

fn set_monitor_running(
    state: &Arc<Mutex<AudioIoState>>,
    device_id: &str,
    generation: u64,
    sample_rate: u32,
    engine_sample_rate: u32,
    recovered: bool,
) {
    if let Ok(mut state) = state.lock() {
        state.selected_monitor_device_id = Some(device_id.to_string());
        state.monitor_status = AudioDeviceStatus::Running;
        state.monitor_error = None;
        state.monitor_retry_attempt = 0;
        state.monitor_generation = generation;
        state.monitor_sample_rate = Some(sample_rate);
        state.monitor_resampling_active = sample_rate != engine_sample_rate;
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
        state.selected_monitor_device_id = Some(device_id.to_string());
        state.monitor_status = AudioDeviceStatus::Recovering;
        state.monitor_error = Some(error.to_string());
        state.monitor_retry_attempt = attempt;
        state.monitor_generation = generation;
        state.monitor_sample_rate = None;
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
    let supported_config = device
        .supported_output_configs()
        .ok()
        .and_then(|configs| choose_output_config(configs, engine_sample_rate))
        .or_else(|| {
            device.default_output_config().ok().filter(|config| {
                config.channels() > 0 && format_rank(config.sample_format()).is_some()
            })
        })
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
    host.device_by_id(&parsed_id)
        .ok_or_else(|| "selected output device is not currently available".to_string())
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
    let mut adapter =
        StereoOutputAdapter::new(engine_sample_rate, output_sample_rate, monitor_bridge);
    let error_callback = move |error: cpal::StreamError| {
        on_error(error.to_string());
    };

    device
        .build_output_stream(
            &config,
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

                for frame in data.chunks_mut(output_channels) {
                    let (left, right) = adapter.next_stereo_frame(&mut engine);
                    if output_channels == 1 {
                        let mono = 0.5 * (left + right);
                        if let Some(sample) = frame.get_mut(0) {
                            *sample = T::from_sample(mono);
                        }
                        continue;
                    }
                    if let Some(sample) = frame.get_mut(0) {
                        *sample = T::from_sample(left);
                    }
                    if let Some(sample) = frame.get_mut(1) {
                        *sample = T::from_sample(right);
                    }
                    for channel in frame.iter_mut().skip(2) {
                        *channel = T::from_sample(0.0);
                    }
                }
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
    let mut adapter =
        MonitorOutputAdapter::new(engine_sample_rate, config.sample_rate, monitor_bridge);
    let error_callback = move |error: cpal::StreamError| {
        on_error(error.to_string());
    };

    device
        .build_output_stream(
            &config,
            move |data: &mut [T], _| {
                if !token.is_active() {
                    for sample in data.iter_mut() {
                        *sample = T::from_sample(0.0);
                    }
                    return;
                }

                for frame in data.chunks_mut(output_channels) {
                    let (left, right) = adapter.next_stereo_frame();
                    if output_channels == 1 {
                        if let Some(sample) = frame.first_mut() {
                            *sample = T::from_sample(0.5 * (left + right));
                        }
                        continue;
                    }
                    if let Some(sample) = frame.get_mut(0) {
                        *sample = T::from_sample(left);
                    }
                    if let Some(sample) = frame.get_mut(1) {
                        *sample = T::from_sample(right);
                    }
                    for channel in frame.iter_mut().skip(2) {
                        *channel = T::from_sample(0.0);
                    }
                }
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
    target_buffered_frames: usize,
    bridge_generation: Option<u64>,
    primed: bool,
    fade_frames_remaining: u32,
    fade_frames_total: u32,
}

impl MonitorOutputAdapter {
    fn new(engine_sample_rate: u32, output_sample_rate: u32, bridge: Arc<MonitorBridge>) -> Self {
        let target_buffered_frames = ((engine_sample_rate as usize * 12) / 1_000)
            .max(32)
            .min(bridge.left.len() / 2);
        let fade_frames_total = (output_sample_rate / 50).max(1);
        Self {
            bridge,
            resampler: FrameResampler::new(2, engine_sample_rate, output_sample_rate),
            source_frame: [0.0; 2],
            output_frame: [0.0; 2],
            target_buffered_frames,
            bridge_generation: None,
            primed: false,
            fade_frames_remaining: fade_frames_total,
            fade_frames_total,
        }
    }

    fn next_stereo_frame(&mut self) -> (f32, f32) {
        let generation = self.bridge.generation();
        if self.bridge_generation != Some(generation) {
            self.bridge.discard_pending();
            self.reset_audio();
            self.bridge_generation = Some(generation);
        }

        if !self.bridge.is_enabled() {
            return (0.0, 0.0);
        }

        let mut buffered = self.bridge.buffered_frames();
        let high_watermark = self.bridge.left.len().saturating_mul(3) / 4;
        if buffered > high_watermark {
            self.bridge.keep_latest(self.target_buffered_frames);
            self.reset_audio();
            buffered = self.bridge.buffered_frames();
        }

        if !self.primed {
            if buffered < self.target_buffered_frames {
                return (0.0, 0.0);
            }
            self.primed = true;
            self.fade_frames_remaining = self.fade_frames_total;
        }

        let target = self.target_buffered_frames.max(1) as f64;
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
        assert!(bridge.buffered_frames() <= adapter.target_buffered_frames);
    }

    #[test]
    fn drift_controller_keeps_independent_clocks_bounded() {
        let bridge = Arc::new(MonitorBridge::new(2_400));
        let mut adapter = MonitorOutputAdapter::new(48_000, 48_000, bridge.clone());
        let _ = adapter.next_stereo_frame();
        bridge.set_enabled(true);
        let _ = adapter.next_stereo_frame();

        for _ in 0..adapter.target_buffered_frames {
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
        assert!(buffered > adapter.target_buffered_frames / 4);
        assert!(buffered < adapter.target_buffered_frames * 3 / 2);
    }

    #[test]
    fn drift_controller_handles_a_slower_monitor_clock() {
        let bridge = Arc::new(MonitorBridge::new(2_400));
        let mut adapter = MonitorOutputAdapter::new(48_000, 48_000, bridge.clone());
        let _ = adapter.next_stereo_frame();
        bridge.set_enabled(true);
        let _ = adapter.next_stereo_frame();

        for _ in 0..adapter.target_buffered_frames {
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
        assert!(buffered > adapter.target_buffered_frames);
        assert!(buffered < adapter.target_buffered_frames * 2);
    }
}
