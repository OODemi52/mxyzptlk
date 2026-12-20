//! Program and Monitor own separate threads, generations and device retries.
//! Only the Program worker can retire the engine's audio consumer.
use std::sync::atomic::{AtomicU64, Ordering};
use std::sync::mpsc::{channel, Receiver, RecvTimeoutError, Sender};
use std::sync::{Arc, Mutex};
use std::thread::{self, JoinHandle};
use std::time::Instant;

use super::super::watch::{StreamWatch, POLL_INTERVAL, STALL_TIMEOUT};
use super::{AudioIoState, CallbackToken, MonitorBridge, OutputFormat, OutputStream};
use mxyzptlk_audio_engine::Engine;
use tracing::{info, warn};

pub struct OutputManager {
    sender: Sender<Command>,
    thread: Option<JoinHandle<()>>,
}

enum Command {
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

struct Retry {
    device_id: String,
    attempt: u32,
    deadline: Instant,
}

enum Path {
    Program(Arc<Mutex<Engine>>),
    Monitor,
}

struct Worker {
    path: Path,
    rate: u32,
    state: Arc<Mutex<AudioIoState>>,
    bridge: Arc<MonitorBridge>,
    sender: Sender<Command>,
    active_generation: Arc<AtomicU64>,
}

impl OutputManager {
    pub fn select_device(&self, device_id: String) -> Result<(), String> {
        let (reply, receiver) = channel();
        self.sender
            .send(Command::Select { device_id, reply })
            .map_err(|_| "output manager is unavailable".to_string())?;
        receiver
            .recv()
            .map_err(|_| "output manager stopped before replying".to_string())?
    }
    pub fn clear_device(&self) -> Result<(), String> {
        let (reply, receiver) = channel();
        self.sender
            .send(Command::Clear { reply })
            .map_err(|_| "output manager is unavailable".to_string())?;
        receiver
            .recv()
            .map_err(|_| "output manager stopped before replying".to_string())
    }
}

impl Drop for OutputManager {
    fn drop(&mut self) {
        let _ = self.sender.send(Command::Shutdown);
        if let Some(thread) = self.thread.take() {
            if thread.thread().id() != thread::current().id() {
                let _ = thread.join();
            }
        }
    }
}

pub fn spawn_output_manager(
    engine: Arc<Mutex<Engine>>,
    rate: u32,
    state: Arc<Mutex<AudioIoState>>,
    bridge: Arc<MonitorBridge>,
) -> OutputManager {
    spawn(Path::Program(engine), rate, state, bridge)
}

pub fn spawn_monitor_output_manager(
    rate: u32,
    state: Arc<Mutex<AudioIoState>>,
    bridge: Arc<MonitorBridge>,
) -> OutputManager {
    spawn(Path::Monitor, rate, state, bridge)
}

fn spawn(
    path: Path,
    rate: u32,
    state: Arc<Mutex<AudioIoState>>,
    bridge: Arc<MonitorBridge>,
) -> OutputManager {
    let (sender, receiver) = channel();
    let name = match path {
        Path::Program(_) => "mxyzptlk-output-manager",
        Path::Monitor => "mxyzptlk-monitor-output-manager",
    };
    let worker = Worker {
        path,
        rate,
        state,
        bridge,
        sender: sender.clone(),
        active_generation: Arc::default(),
    };
    let thread = thread::Builder::new()
        .name(name.into())
        .spawn(move || worker.run(receiver, Worker::open))
        .expect("failed to start output manager");
    OutputManager {
        sender,
        thread: Some(thread),
    }
}

impl Worker {
    fn open(
        &self,
        device_id: &str,
        token: CallbackToken,
    ) -> Result<(OutputStream, OutputFormat), String> {
        let setup = super::select_output_setup(device_id, self.rate)?;
        let format = OutputFormat {
            sample_rate: setup.sample_rate,
            channels: setup.output_channels,
        };
        let generation = token.generation;
        let sender = self.sender.clone();
        let failed = move |error| {
            let _ = sender.send(Command::StreamFailed { generation, error });
        };
        let stream = match &self.path {
            Path::Program(engine) => super::start_output(
                engine.clone(),
                setup,
                self.rate,
                self.bridge.clone(),
                token,
                failed,
            ),
            Path::Monitor => {
                super::start_monitor_output(setup, self.rate, self.bridge.clone(), token, failed)
            }
        }?;
        Ok((stream, format))
    }

    fn retire<S>(&self, active: Option<(S, StreamWatch<OutputFormat>)>) {
        self.active_generation.store(0, Ordering::Release);
        match &self.path {
            Path::Program(engine) => {
                // Wait for the old callback before dropping its remaining
                // frames. The raw recorder has its own independent input.
                drop(active);
                self.bridge.invalidate();
                if let Ok(mut engine) = engine.lock() {
                    engine.suspend_live_input();
                }
            }
            Path::Monitor => {
                self.bridge.set_enabled(false);
                drop(active);
            }
        }
    }

    fn running(&self, watch: &StreamWatch<OutputFormat>, recovered: bool) {
        let publish = match self.path {
            Path::Program(_) => super::set_output_running,
            Path::Monitor => super::set_monitor_running,
        };
        publish(
            &self.state,
            &watch.device_id,
            watch.generation,
            watch.format,
            self.rate,
            recovered,
        );
    }

    fn retry(&self, device_id: String, generation: u64, attempt: u32, error: &str) -> Retry {
        let publish = match self.path {
            Path::Program(_) => super::set_output_recovering,
            Path::Monitor => super::set_monitor_recovering,
        };
        publish(&self.state, &device_id, generation, attempt, error);
        warn!(%device_id,generation,attempt,%error,"Output unavailable, retrying selected device");
        Retry {
            device_id,
            attempt,
            deadline: Instant::now() + super::retry_delay(attempt),
        }
    }

    fn observe(&self, watch: &mut StreamWatch<OutputFormat>, now: Instant) -> Option<Command> {
        if self.active_generation.load(Ordering::Acquire) != watch.generation {
            return None;
        }
        let awaiting = watch.retry_attempt != 0 && watch.last_frames == 0;
        if watch.stalled(now) {
            return Some(Command::StreamFailed {
                generation: watch.generation,
                error: format!(
                    "No output callbacks for {} seconds",
                    STALL_TIMEOUT.as_secs()
                ),
            });
        }
        if awaiting && watch.last_frames != 0 {
            info!(device_id=%watch.device_id,generation=watch.generation,attempts=watch.retry_attempt,"Output device recovered");
            self.running(watch, true);
        }
        None
    }

    // Tests supply an in-memory stream to exercise the same selection,
    // callback and shutdown paths without changing the Mac's audio devices.
    fn run<S>(
        self,
        receiver: Receiver<Command>,
        mut open: impl FnMut(&Self, &str, CallbackToken) -> Result<(S, OutputFormat), String>,
    ) {
        let mut generation = 0_u64;
        let mut active: Option<(S, StreamWatch<OutputFormat>)> = None;
        let mut retry: Option<Retry> = None;
        loop {
            let command = if let Some((_, watch)) = active.as_mut() {
                match receiver.recv_timeout(POLL_INTERVAL) {
                    Ok(command) => Some(command),
                    Err(RecvTimeoutError::Timeout) => match self.observe(watch, Instant::now()) {
                        Some(failed) => Some(failed),
                        None => continue,
                    },
                    Err(RecvTimeoutError::Disconnected) => break,
                }
            } else if let Some(pending) = retry.as_ref() {
                match receiver
                    .recv_timeout(pending.deadline.saturating_duration_since(Instant::now()))
                {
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

            let (device_id, previous_attempt, reply) = match command {
                Some(Command::Select { device_id, reply }) => {
                    generation = generation.wrapping_add(1).max(1);
                    retry = None;
                    self.retire(active.take());
                    match self.path {
                        Path::Program(_) => {
                            super::set_output_starting(&self.state, &device_id, generation)
                        }
                        Path::Monitor => {
                            super::set_monitor_starting(&self.state, &device_id, generation)
                        }
                    }
                    (device_id, 0, Some(reply))
                }
                Some(Command::Clear { reply }) => {
                    generation = generation.wrapping_add(1).max(1);
                    retry = None;
                    self.retire(active.take());
                    match self.path {
                        Path::Program(_) => super::set_output_stopped(&self.state, generation),
                        Path::Monitor => super::set_monitor_stopped(&self.state, generation),
                    }
                    let _ = reply.send(());
                    continue;
                }
                Some(Command::StreamFailed {
                    generation: failed,
                    error,
                }) => {
                    let Some((_, watch)) = active
                        .as_ref()
                        .filter(|(_, watch)| watch.generation == failed)
                    else {
                        continue;
                    };
                    let device_id = watch.device_id.clone();
                    let attempt = watch.next_attempt(watch.format.sample_rate);
                    generation = generation.wrapping_add(1).max(1);
                    self.retire(active.take());
                    retry = Some(self.retry(device_id, generation, attempt, &error));
                    continue;
                }
                Some(Command::Shutdown) => break,
                None => {
                    let Some(pending) = retry.take() else {
                        continue;
                    };
                    (pending.device_id, pending.attempt, None)
                }
            };
            let completed_frames = Arc::default();
            self.active_generation.store(generation, Ordering::Release);
            let token = CallbackToken {
                generation,
                active_generation: self.active_generation.clone(),
                completed_frames: Arc::clone(&completed_frames),
            };
            let result = match open(&self, &device_id, token) {
                Ok((stream, format)) => {
                    if matches!(self.path, Path::Monitor) {
                        self.bridge.set_enabled(true);
                    }
                    let mut watch =
                        StreamWatch::new(&device_id, generation, completed_frames, format);
                    watch.retry_attempt = previous_attempt;
                    // An automatic reopen needs at least one real callback
                    // before the status can claim the device has recovered.
                    if previous_attempt == 0 {
                        self.running(&watch, false);
                    }
                    active = Some((stream, watch));
                    Ok(())
                }
                Err(error) => {
                    self.active_generation.store(0, Ordering::Release);
                    // Never reuse a token if a stream was built but play failed.
                    generation = generation.wrapping_add(1).max(1);
                    retry = Some(self.retry(
                        device_id,
                        generation,
                        previous_attempt.saturating_add(1),
                        &error,
                    ));
                    Err(error)
                }
            };
            if let Some(reply) = reply {
                let _ = reply.send(result);
            }
        }
        self.retire(active);
    }
}

#[cfg(test)]
mod tests {
    use super::*;
    use crate::audio_io::AudioDeviceStatus;
    use mxyzptlk_audio_engine::{input_swap_channel, EngineConfiguration};
    use std::time::Duration;

    const FORMAT: OutputFormat = OutputFormat {
        sample_rate: 48_000,
        channels: 2,
    };
    fn worker(
        path: Path,
        state: &Arc<Mutex<AudioIoState>>,
        bridge: &Arc<MonitorBridge>,
    ) -> (Worker, Receiver<Command>) {
        let (sender, receiver) = channel();
        (
            Worker {
                path,
                rate: 48_000,
                state: state.clone(),
                bridge: bridge.clone(),
                sender,
                active_generation: Arc::default(),
            },
            receiver,
        )
    }
    fn simulated(
        path: Path,
        state: &Arc<Mutex<AudioIoState>>,
        bridge: &Arc<MonitorBridge>,
    ) -> (OutputManager, Receiver<(String, CallbackToken)>) {
        let (worker, rx) = worker(path, state, bridge);
        let sender = worker.sender.clone();
        let (notify, opens) = channel();
        let thread = thread::spawn(move || {
            worker.run(rx, move |_, id, token| {
                notify.send((id.to_owned(), token)).unwrap();
                if id == "absent" {
                    return Err("cannot start".into());
                }
                Ok(((), FORMAT))
            })
        });
        (
            OutputManager {
                sender,
                thread: Some(thread),
            },
            opens,
        )
    }

    fn next(rx: &Receiver<(String, CallbackToken)>, expected: &str) -> CallbackToken {
        let (id, token) = rx.recv_timeout(Duration::from_secs(5)).unwrap();
        assert_eq!(id, expected);
        token
    }
    fn fail(manager: &OutputManager, token: &CallbackToken) {
        manager
            .sender
            .send(Command::StreamFailed {
                generation: token.generation,
                error: "test disconnect".into(),
            })
            .unwrap();
    }

    #[test]
    fn monitor_retries_only_its_uid_and_waits_for_a_callback_without_restarting_program() {
        let state = Arc::new(Mutex::new(AudioIoState::new(48_000)));
        let bridge = Arc::new(MonitorBridge::new(1024));
        let config = EngineConfiguration {
            sample_rate: 48_000,
            block_size: 256,
            channel_count: 2,
            bus_count: 1,
        };
        let (_controller, receiver) = input_swap_channel(config);
        let engine = Arc::new(Mutex::new(Engine::new(config, receiver)));
        let (program, prx) = simulated(Path::Program(engine), &state, &bridge);
        let (monitor, mrx) = simulated(Path::Monitor, &state, &bridge);
        program.select_device("jack".into()).unwrap();
        monitor.select_device("phones".into()).unwrap();
        let main = next(&prx, "jack");
        let old = next(&mrx, "phones");
        fail(&monitor, &old);
        let current = next(&mrx, "phones");
        assert!(!old.is_active());
        assert_ne!(old.generation, current.generation);
        assert!(main.is_active());
        let before = state.lock().unwrap().clone();
        assert_eq!(before.monitor_status, AudioDeviceStatus::Recovering);
        assert_eq!(before.monitor_last_recovered_at_epoch_ms, None);
        assert_eq!(before.output_status, AudioDeviceStatus::Running);
        // A delayed error from the first stream must not affect the retry.
        fail(&monitor, &old);
        current.completed_frames.store(256, Ordering::Relaxed);
        let deadline = Instant::now() + Duration::from_secs(5);
        while state.lock().unwrap().monitor_status != AudioDeviceStatus::Running {
            assert!(Instant::now() < deadline);
            thread::park_timeout(Duration::from_millis(5));
        }
        let after = state.lock().unwrap().clone();
        assert_eq!(after.monitor_stream_errors, 1);
        assert!(after.monitor_last_recovered_at_epoch_ms.is_some());
        assert_eq!(after.output_generation, main.generation);
        assert_eq!(after.output_stream_errors, 0);
        assert!(bridge.is_enabled());
        // A clear queued after a fault cancels its retry. An explicit new
        // selection must own a different generation even after play() failed.
        fail(&program, &main);
        program.clear_device().unwrap();
        assert!(!main.is_active());
        assert!(bridge.is_enabled());
        assert!(current.is_active());
        assert!(program.select_device("absent".into()).is_err());
        let failed = next(&prx, "absent");
        let second = next(&prx, "absent");
        assert_ne!(failed.generation, second.generation);
        assert!(!failed.is_active());
        program.select_device("hdmi".into()).unwrap();
        let replacement = next(&prx, "hdmi");
        assert!(replacement.is_active());
        assert!(!second.is_active());
        monitor.clear_device().unwrap();
        assert!(!bridge.is_enabled());
        assert!(replacement.is_active());
        assert_eq!(
            state.lock().unwrap().selected_output_device_id.as_deref(),
            Some("hdmi")
        );
    }

    #[test]
    fn zero_sample_values_are_healthy_but_missing_output_callbacks_trigger_recovery() {
        let state = Arc::new(Mutex::new(AudioIoState::new(48_000)));
        let bridge = Arc::new(MonitorBridge::new(1024));
        let (worker, _) = worker(Path::Monitor, &state, &bridge);
        let mut watch = StreamWatch::new("headset", 5, Arc::default(), FORMAT);
        worker.active_generation.store(5, Ordering::Release);
        for _ in 0..100 {
            watch.completed_frames.fetch_add(64, Ordering::Relaxed);
            let now = watch.last_poll + POLL_INTERVAL;
            assert!(worker.observe(&mut watch, now).is_none());
        }
        for _ in 0..29 {
            let now = watch.last_poll + POLL_INTERVAL;
            assert!(worker.observe(&mut watch, now).is_none());
        }
        let wake = watch.last_poll + Duration::from_secs(3600);
        assert!(worker.observe(&mut watch, wake).is_none());
        for _ in 0..29 {
            let now = watch.last_poll + POLL_INTERVAL;
            assert!(worker.observe(&mut watch, now).is_none());
        }
        let now = watch.last_poll + POLL_INTERVAL;
        assert!(matches!(
            worker.observe(&mut watch, now),
            Some(Command::StreamFailed { generation: 5, .. })
        ));
        worker.active_generation.store(6, Ordering::Release);
        assert!(worker.observe(&mut watch, now + POLL_INTERVAL).is_none());
    }
}
