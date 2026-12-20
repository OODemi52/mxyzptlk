use tauri::Manager;
use tracing_appender::non_blocking::WorkerGuard;
use tracing_appender::rolling::{RollingFileAppender, Rotation};
use tracing_subscriber::EnvFilter;

const RETAINED_LOG_FILES: usize = 15;

pub fn init(app_handle: &tauri::AppHandle) -> Result<WorkerGuard, String> {
    let log_dir = app_handle
        .path()
        .app_log_dir()
        .map_err(|error| error.to_string())?;
    std::fs::create_dir_all(&log_dir).map_err(|error| error.to_string())?;

    let file_appender = RollingFileAppender::builder()
        .rotation(Rotation::DAILY)
        .filename_prefix("mxyzptlk.log")
        // The appender can briefly retain one fewer than the configured
        // maximum, so 15 keeps roughly two weeks of daily diagnostics.
        .max_log_files(RETAINED_LOG_FILES)
        .build(&log_dir)
        .map_err(|error| error.to_string())?;
    let (non_blocking, guard) = tracing_appender::non_blocking(file_appender);

    let env_filter =
        EnvFilter::try_from_default_env().unwrap_or_else(|_| EnvFilter::new("info,mxyzptlk=debug"));

    tracing_subscriber::fmt()
        .with_env_filter(env_filter)
        .with_writer(non_blocking)
        .with_ansi(false)
        .init();

    Ok(guard)
}
