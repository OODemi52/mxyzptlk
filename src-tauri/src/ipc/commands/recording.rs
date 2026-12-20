use crate::app_state::AppState;
use crate::recording::export::ExportStatus;
use crate::recording::playback::PlaybackStatus;
use crate::recording::{session::SessionSummary, RecordingStatus};
use crate::services::playback;
use crate::services::recording;
use tauri::{AppHandle, Manager};

// All disk work and recorder joins run on a blocking worker, never the WebView
// event loop. A UI reload does not own or stop the recorder.
async fn task<R: Send + 'static>(
    app: AppHandle,
    action: impl FnOnce(&AppState) -> Result<R, String> + Send + 'static,
) -> Result<R, String> {
    tauri::async_runtime::spawn_blocking(move || action(app.state::<AppState>().inner()))
        .await
        .map_err(|error| format!("Recording task failed: {error}"))?
}

#[tauri::command]
pub async fn get_recording_status(app: AppHandle) -> Result<RecordingStatus, String> {
    task(app, |state| state.recorder.status()).await
}

#[tauri::command]
pub async fn start_recording(
    app: AppHandle,
    name: String,
    folder: Option<String>,
) -> Result<RecordingStatus, String> {
    task(app, move |state| {
        recording::start_recording(state, name, folder)
    })
    .await
}

#[tauri::command]
pub async fn stop_recording(app: AppHandle) -> Result<RecordingStatus, String> {
    task(app, recording::stop_recording).await
}

#[tauri::command]
pub async fn list_recording_sessions(
    app: AppHandle,
    folder: Option<String>,
) -> Result<Vec<SessionSummary>, String> {
    task(app, move |state| recording::list_sessions(state, folder)).await
}

#[tauri::command]
pub async fn recover_recording_session(
    app: AppHandle,
    path: String,
) -> Result<SessionSummary, String> {
    task(app, move |state| recording::recover_session(state, path)).await
}

#[tauri::command]
pub async fn open_recording_session(app: AppHandle, path: String) -> Result<(), String> {
    use tauri_plugin_opener::OpenerExt;
    tauri::async_runtime::spawn_blocking(move || {
        let folder = std::path::Path::new(&path)
            .canonicalize()
            .map_err(|error| error.to_string())?;
        crate::recording::session::load(&folder)?;
        app.opener()
            .open_path(folder.to_string_lossy().into_owned(), None::<String>)
            .map_err(|error| error.to_string())
    })
    .await
    .map_err(|error| error.to_string())?
}

#[tauri::command]
pub async fn get_playback_status(app: AppHandle) -> Result<PlaybackStatus, String> {
    task(app, |state| state.playback.status()).await
}

#[tauri::command]
pub async fn open_recording_playback(
    app: AppHandle,
    path: String,
) -> Result<PlaybackStatus, String> {
    task(app, move |state| playback::open(state, path)).await
}

#[tauri::command]
pub async fn set_recording_playback(
    app: AppHandle,
    playing: bool,
) -> Result<PlaybackStatus, String> {
    task(app, move |state| playback::set_playing(state, playing)).await
}

#[tauri::command]
pub async fn seek_recording_playback(
    app: AppHandle,
    seconds: f64,
    loop_start_seconds: Option<f64>,
    loop_end_seconds: Option<f64>,
) -> Result<PlaybackStatus, String> {
    task(app, move |state| {
        playback::seek(state, seconds, loop_start_seconds, loop_end_seconds)
    })
    .await
}

#[tauri::command]
pub async fn set_playback_program(app: AppHandle, enabled: bool) -> Result<PlaybackStatus, String> {
    task(app, move |state| playback::set_program(state, enabled)).await
}

#[tauri::command]
pub async fn return_to_live_input(app: AppHandle) -> Result<PlaybackStatus, String> {
    task(app, playback::return_to_live).await
}

#[tauri::command]
pub async fn save_recording_mix(app: AppHandle) -> Result<(), String> {
    task(app, playback::save_mix).await
}

#[tauri::command]
pub async fn get_export_status(app: AppHandle) -> Result<ExportStatus, String> {
    task(app, |state| state.exporter.status()).await
}

#[tauri::command]
pub async fn export_recording_mix(app: AppHandle) -> Result<ExportStatus, String> {
    task(app, |state| {
        let _input = state
            .input_device_lock
            .lock()
            .map_err(|_| "Input selection unavailable.")?;
        if state.closing.load(std::sync::atomic::Ordering::Acquire) {
            return Err("The application is closing; export cannot start.".into());
        }
        let recording = state.recorder.status()?;
        if recording.recording || recording.finishing {
            return Err("Stop recording before exporting a mix.".into());
        }
        let playback = state.playback.status()?;
        let path = playback
            .session_path
            .ok_or("Open a recording before exporting its mix.")?;
        let mix = crate::services::persistence::capture_profile(state)?;
        state.exporter.start(std::path::PathBuf::from(path), mix)
    })
    .await
}

#[tauri::command]
pub async fn cancel_recording_export(app: AppHandle) -> Result<ExportStatus, String> {
    task(app, |state| state.exporter.cancel()).await
}

#[tauri::command]
pub async fn open_recording_export(app: AppHandle, path: String) -> Result<(), String> {
    use tauri_plugin_opener::OpenerExt;
    tauri::async_runtime::spawn_blocking(move || {
        let folder = std::path::Path::new(&path)
            .canonicalize()
            .map_err(|error| error.to_string())?;
        let state = app.state::<AppState>();
        let status = state.exporter.status()?;
        let expected = status.output_path.ok_or("No export is available.")?;
        if folder
            != std::path::Path::new(&expected)
                .canonicalize()
                .map_err(|error| error.to_string())?
        {
            return Err("The requested folder does not match the current export.".into());
        }
        app.opener()
            .open_path(folder.to_string_lossy().into_owned(), None::<String>)
            .map_err(|error| error.to_string())
    })
    .await
    .map_err(|error| error.to_string())?
}
