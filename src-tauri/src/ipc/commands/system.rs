use tauri::AppHandle;

use crate::services;

#[tauri::command]
pub fn get_log_dir(app: AppHandle) -> Result<String, String> {
    services::system::get_log_dir(app)
}
