use tauri::{AppHandle, Manager};

use crate::app_state::AppState;
use crate::services;
use crate::services::persistence::ProfileSummary;

// Profile saves/recalls include durable disk commits. Never perform those on
// the window thread, where slow storage could stall every UI interaction.
async fn task<T: Send + 'static>(
    app: AppHandle,
    action: impl FnOnce(&AppState) -> Result<T, String> + Send + 'static,
) -> Result<T, String> {
    tauri::async_runtime::spawn_blocking(move || action(app.state::<AppState>().inner()))
        .await
        .map_err(|error| format!("Profile task failed: {error}"))?
}

#[tauri::command]
pub async fn list_profiles(app: AppHandle) -> Result<Vec<ProfileSummary>, String> {
    task(app, services::persistence::list_named_profiles).await
}

#[tauri::command]
pub async fn save_profile(app: AppHandle, name: String) -> Result<(), String> {
    task(app, move |state| {
        services::persistence::save_named_profile(state, name)
    })
    .await
}

#[tauri::command]
pub async fn load_profile(app: AppHandle, name: String) -> Result<(), String> {
    task(app, move |state| {
        services::persistence::load_named_profile(state, name)
    })
    .await
}

#[tauri::command]
pub async fn delete_profile(app: AppHandle, name: String) -> Result<(), String> {
    task(app, move |state| {
        services::persistence::delete_named_profile(state, name)
    })
    .await
}

#[tauri::command]
pub async fn import_profile(
    app: AppHandle,
    document: String,
    name: Option<String>,
) -> Result<String, String> {
    task(app, move |state| {
        services::profile_files::import_profile(state, &document, name)
    })
    .await
}

#[tauri::command]
pub async fn export_profile(app: AppHandle, name: String) -> Result<String, String> {
    tauri::async_runtime::spawn_blocking(move || {
        let app_data = app
            .path()
            .app_data_dir()
            .map_err(|error| error.to_string())?;
        services::profile_files::export_profile(app.state::<AppState>().inner(), &app_data, name)
            .map(|path| path.to_string_lossy().into_owned())
    })
    .await
    .map_err(|error| format!("Profile export task failed: {error}"))?
}

#[tauri::command]
pub async fn open_profile_exports(app: AppHandle) -> Result<(), String> {
    use tauri_plugin_opener::OpenerExt;
    tauri::async_runtime::spawn_blocking(move || {
        let app_data = app
            .path()
            .app_data_dir()
            .map_err(|error| error.to_string())?;
        let folder = services::profile_files::exports_folder(&app_data)?;
        app.opener()
            .open_path(folder.to_string_lossy().into_owned(), None::<String>)
            .map_err(|error| error.to_string())
    })
    .await
    .map_err(|error| format!("Profile folder task failed: {error}"))?
}
