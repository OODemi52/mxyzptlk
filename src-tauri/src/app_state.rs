use std::path::PathBuf;
use std::sync::atomic::AtomicBool;
use std::sync::{Arc, Mutex};

use mxyzptlk_audio_engine::{input_swap_channel, Engine, EngineConfiguration, EngineHandle};
use tracing::info;

use crate::audio_io::input::{spawn_input_manager, InputDiagnostics, InputManager};
use crate::audio_io::output::{
    spawn_monitor_output_manager, spawn_output_manager, MonitorBridge, OutputManager,
};
use crate::audio_io::AudioIoState;
use crate::linking::LinkingState;
use crate::mute_groups::MuteGroupsState;
use crate::persistence::PersistedState;
use crate::recording::export::Exporter;
use crate::recording::playback::Playback;
use crate::recording::Recorder;

pub struct AppState {
    pub closing: AtomicBool,
    pub engine: EngineHandle,
    pub input_manager: InputManager,
    pub input_diagnostics: Arc<InputDiagnostics>,
    pub input_device_lock: Mutex<()>,
    pub output_manager: OutputManager,
    pub monitor_output_manager: OutputManager,
    pub monitor_bridge: Arc<MonitorBridge>,
    pub audio_io_state: Arc<Mutex<AudioIoState>>,
    pub output_device_lock: Mutex<()>,
    pub linking: Mutex<LinkingState>,
    pub mute_groups: Mutex<MuteGroupsState>,
    pub persistence_path: PathBuf,
    pub persisted_state: Mutex<PersistedState>,
    /// Serializes profile capture, recall, and autosave outside audio callbacks.
    pub profile_lock: Mutex<()>,
    pub recorder: Recorder,
    pub playback: Playback,
    pub exporter: Exporter,
}

impl AppState {
    pub fn new(
        config: EngineConfiguration,
        persistence_path: PathBuf,
        persisted_state: PersistedState,
    ) -> Self {
        let (input_sender, input_receiver) = input_swap_channel(config);
        let engine_runtime = Arc::new(Mutex::new(Engine::new(config, input_receiver)));
        let handle = engine_runtime
            .lock()
            .expect("engine lock poisoned during startup")
            .handle();
        let audio_io_state = Arc::new(Mutex::new(AudioIoState::new(config.sample_rate)));
        let input_diagnostics = Arc::new(InputDiagnostics::default());
        let recordings_path = persistence_path
            .parent()
            .unwrap_or(std::path::Path::new("."))
            .join("recordings");
        let recorder = Recorder::new(recordings_path);
        let input_manager = spawn_input_manager(
            input_sender,
            config,
            audio_io_state.clone(),
            handle.signal_state.clone(),
            input_diagnostics.clone(),
            recorder.buffer.clone(),
        );
        let monitor_bridge = Arc::new(MonitorBridge::new(
            mxyzptlk_audio_engine::io::live_buffer_capacity(config.sample_rate),
        ));
        let output_manager = spawn_output_manager(
            engine_runtime.clone(),
            config.sample_rate,
            audio_io_state.clone(),
            monitor_bridge.clone(),
        );
        let monitor_output_manager = spawn_monitor_output_manager(
            config.sample_rate,
            audio_io_state.clone(),
            monitor_bridge.clone(),
        );

        info!(
            sample_rate = config.sample_rate,
            block_size = config.block_size,
            channels = config.channel_count,
            "Audio engine started"
        );

        Self {
            closing: AtomicBool::new(false),
            engine: handle,
            input_manager,
            input_diagnostics,
            input_device_lock: Mutex::new(()),
            output_manager,
            monitor_output_manager,
            monitor_bridge,
            audio_io_state,
            output_device_lock: Mutex::new(()),
            linking: Mutex::new(LinkingState::new(config.channel_count, config.bus_count)),
            mute_groups: Mutex::new(MuteGroupsState::new(config.channel_count, config.bus_count)),
            persistence_path,
            persisted_state: Mutex::new(persisted_state),
            profile_lock: Mutex::new(()),
            recorder,
            playback: Playback::new(),
            exporter: Exporter::new(),
        }
    }
}
