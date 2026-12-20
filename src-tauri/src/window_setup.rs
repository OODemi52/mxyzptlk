use tauri::{LogicalSize, Manager, Size};

const STARTUP_WINDOW_RATIO: f64 = 0.90;
const STARTUP_MIN_WIDTH: f64 = 1200.0;
const STARTUP_MIN_HEIGHT: f64 = 760.0;
const STARTUP_MAX_WIDTH: f64 = 1800.0;
const STARTUP_MAX_HEIGHT: f64 = 1100.0;

fn compute_startup_dimension(
    monitor_dimension: f64,
    ratio: f64,
    min_dimension: f64,
    max_dimension: f64,
) -> f64 {
    let preferred = monitor_dimension * ratio;
    let max_allowed = max_dimension.min(monitor_dimension);

    if max_allowed < min_dimension {
        monitor_dimension
    } else {
        preferred.clamp(min_dimension, max_allowed)
    }
}

pub fn apply_startup_window_size(app_handle: &tauri::AppHandle) {
    if let Some(window) = app_handle.get_webview_window("main") {
        if let Ok(Some(monitor)) = window.current_monitor() {
            let monitor_size = monitor.size();
            let scale_factor = monitor.scale_factor();
            let monitor_width = monitor_size.width as f64 / scale_factor;
            let monitor_height = monitor_size.height as f64 / scale_factor;

            let target_width = compute_startup_dimension(
                monitor_width,
                STARTUP_WINDOW_RATIO,
                STARTUP_MIN_WIDTH,
                STARTUP_MAX_WIDTH,
            );

            let target_height = compute_startup_dimension(
                monitor_height,
                STARTUP_WINDOW_RATIO,
                STARTUP_MIN_HEIGHT,
                STARTUP_MAX_HEIGHT,
            );

            if let Err(error) =
                window.set_size(Size::Logical(LogicalSize::new(target_width, target_height)))
            {
                tracing::warn!(%error, "Failed to set startup window size");
            }

            if let Err(error) = window.center() {
                tracing::warn!(%error, "Failed to center startup window");
            }
        }
    }
}
