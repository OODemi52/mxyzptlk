use std::collections::VecDeque;
use std::sync::{Arc, Mutex, MutexGuard};
use std::time::{Duration, Instant, SystemTime, UNIX_EPOCH};

use serde::Serialize;
use tauri::State;

const RELOAD_LIMIT: usize = 3;
const RELOAD_WINDOW: Duration = Duration::from_secs(60);

#[derive(Clone, Default)]
pub struct UiRecovery {
    inner: Arc<Mutex<UiRecoveryState>>,
}

#[derive(Default)]
struct UiRecoveryState {
    reload_attempts: VecDeque<Instant>,
    recovery_started_at: Option<Instant>,
    diagnostics: UiRecoveryDiagnostics,
}

#[derive(Clone, Debug, Default, Serialize)]
pub struct UiRecoveryDiagnostics {
    pub webview_termination_count: u64,
    pub automatic_reload_attempt_count: u64,
    pub automatic_reload_suppressed_count: u64,
    pub ui_ready_count: u64,
    pub recovery_pending: bool,
    pub notice_pending: bool,
    pub last_termination_epoch_ms: Option<u64>,
    pub last_reload_attempt_epoch_ms: Option<u64>,
    pub last_ui_ready_epoch_ms: Option<u64>,
    pub last_recovery_duration_ms: Option<u64>,
    pub last_reload_error: Option<String>,
    pub last_webview_label: Option<String>,
    pub last_url: Option<String>,
}

struct TerminationRecord {
    reload_allowed: bool,
    termination_count: u64,
    reload_attempt_count: u64,
    reload_suppressed_count: u64,
}

struct UiReadyRecord {
    diagnostics: UiRecoveryDiagnostics,
    recovered: bool,
}

impl UiRecovery {
    fn lock(&self) -> MutexGuard<'_, UiRecoveryState> {
        self.inner
            .lock()
            .unwrap_or_else(std::sync::PoisonError::into_inner)
    }

    fn record_termination(&self, webview_label: String, url: Option<String>) -> TerminationRecord {
        let now = Instant::now();
        let now_epoch_ms = epoch_ms();
        let mut state = self.lock();

        while state
            .reload_attempts
            .front()
            .is_some_and(|attempt| now.duration_since(*attempt) >= RELOAD_WINDOW)
        {
            state.reload_attempts.pop_front();
        }

        state.diagnostics.webview_termination_count += 1;
        state.diagnostics.recovery_pending = true;
        state.diagnostics.notice_pending = true;
        state.diagnostics.last_termination_epoch_ms = Some(now_epoch_ms);
        state.diagnostics.last_webview_label = Some(webview_label);
        state.diagnostics.last_url = url;
        state.recovery_started_at.get_or_insert(now);

        let reload_allowed = state.reload_attempts.len() < RELOAD_LIMIT;
        if reload_allowed {
            state.reload_attempts.push_back(now);
            state.diagnostics.automatic_reload_attempt_count += 1;
            state.diagnostics.last_reload_attempt_epoch_ms = Some(now_epoch_ms);
            state.diagnostics.last_reload_error = None;
        } else {
            state.diagnostics.automatic_reload_suppressed_count += 1;
            state.diagnostics.last_reload_error = Some(format!(
                "automatic reload suppressed after {RELOAD_LIMIT} attempts in {} seconds",
                RELOAD_WINDOW.as_secs()
            ));
        }

        TerminationRecord {
            reload_allowed,
            termination_count: state.diagnostics.webview_termination_count,
            reload_attempt_count: state.diagnostics.automatic_reload_attempt_count,
            reload_suppressed_count: state.diagnostics.automatic_reload_suppressed_count,
        }
    }

    fn record_reload_result(&self, result: &tauri::Result<()>) {
        if let Err(error) = result {
            self.lock().diagnostics.last_reload_error = Some(error.to_string());
        }
    }

    fn record_ui_ready(&self) -> UiReadyRecord {
        let now = Instant::now();
        let mut state = self.lock();
        let recovered = state.diagnostics.recovery_pending;

        state.diagnostics.ui_ready_count += 1;
        state.diagnostics.last_ui_ready_epoch_ms = Some(epoch_ms());
        state.diagnostics.recovery_pending = false;
        if let Some(started_at) = state.recovery_started_at.take() {
            state.diagnostics.last_recovery_duration_ms =
                Some(duration_ms(now.duration_since(started_at)));
        }

        UiReadyRecord {
            diagnostics: state.diagnostics.clone(),
            recovered,
        }
    }

    fn snapshot(&self) -> UiRecoveryDiagnostics {
        self.lock().diagnostics.clone()
    }

    fn acknowledge(&self) -> UiRecoveryDiagnostics {
        let mut state = self.lock();
        state.diagnostics.notice_pending = false;
        state.diagnostics.clone()
    }
}

pub fn configure_builder(
    builder: tauri::Builder<tauri::Wry>,
    recovery: UiRecovery,
) -> tauri::Builder<tauri::Wry> {
    #[cfg(any(target_os = "macos", target_os = "ios"))]
    {
        builder.on_web_content_process_terminate(move |webview| {
            let label = webview.label().to_string();
            let url = webview.url().ok().map(|url| url.to_string());
            let record = recovery.record_termination(label.clone(), url.clone());

            tracing::error!(
                webview_label = %label,
                url = url.as_deref().unwrap_or("unavailable"),
                termination_count = record.termination_count,
                reload_attempt_count = record.reload_attempt_count,
                reload_suppressed_count = record.reload_suppressed_count,
                "Web content process terminated"
            );

            if !record.reload_allowed {
                tracing::error!(
                    webview_label = %label,
                    reload_limit = RELOAD_LIMIT,
                    reload_window_seconds = RELOAD_WINDOW.as_secs(),
                    "Automatic interface reload suppressed by rate limit"
                );
                return;
            }

            let result = webview.reload();
            recovery.record_reload_result(&result);
            match result {
                Ok(()) => tracing::warn!(
                    webview_label = %label,
                    "Requested interface reload; the audio engine remains active"
                ),
                Err(error) => tracing::error!(
                    webview_label = %label,
                    %error,
                    "Failed to request interface reload"
                ),
            }
        })
    }

    #[cfg(not(any(target_os = "macos", target_os = "ios")))]
    {
        let _ = recovery;
        builder
    }
}

#[tauri::command]
pub fn get_ui_recovery_diagnostics(recovery: State<'_, UiRecovery>) -> UiRecoveryDiagnostics {
    recovery.snapshot()
}

#[tauri::command]
pub fn report_ui_ready(recovery: State<'_, UiRecovery>) -> UiRecoveryDiagnostics {
    let record = recovery.record_ui_ready();

    if record.recovered {
        tracing::warn!(
            recovery_duration_ms = record
                .diagnostics
                .last_recovery_duration_ms
                .unwrap_or_default(),
            termination_count = record.diagnostics.webview_termination_count,
            "Interface recovered and reported ready; the audio engine remained active"
        );
    } else {
        tracing::info!("Interface reported ready");
    }

    record.diagnostics
}

#[tauri::command]
pub fn acknowledge_ui_recovery(recovery: State<'_, UiRecovery>) -> UiRecoveryDiagnostics {
    recovery.acknowledge()
}

fn epoch_ms() -> u64 {
    SystemTime::now()
        .duration_since(UNIX_EPOCH)
        .map(|duration| duration.as_millis() as u64)
        .unwrap_or_default()
}

fn duration_ms(duration: Duration) -> u64 {
    duration.as_millis().try_into().unwrap_or(u64::MAX)
}

#[cfg(test)]
mod tests {
    use super::*;

    #[test]
    fn suppresses_reload_after_three_attempts_in_the_window() {
        let recovery = UiRecovery::default();

        for attempt in 0..RELOAD_LIMIT {
            let record = recovery.record_termination(format!("main-{attempt}"), None);
            assert!(record.reload_allowed);
        }

        let suppressed = recovery.record_termination("main".to_string(), None);
        let diagnostics = recovery.snapshot();

        assert!(!suppressed.reload_allowed);
        assert_eq!(diagnostics.webview_termination_count, 4);
        assert_eq!(diagnostics.automatic_reload_attempt_count, 3);
        assert_eq!(diagnostics.automatic_reload_suppressed_count, 1);
        assert!(diagnostics.recovery_pending);
        assert!(diagnostics.notice_pending);
    }

    #[test]
    fn ready_and_acknowledge_have_separate_lifecycles() {
        let recovery = UiRecovery::default();
        recovery.record_termination("main".to_string(), Some("tauri://localhost".to_string()));

        let ready = recovery.record_ui_ready();
        assert!(ready.recovered);
        assert!(!ready.diagnostics.recovery_pending);
        assert!(ready.diagnostics.notice_pending);
        assert!(ready.diagnostics.last_recovery_duration_ms.is_some());

        let repeated_ready = recovery.record_ui_ready();
        assert!(!repeated_ready.recovered);
        assert_eq!(
            repeated_ready.diagnostics.last_recovery_duration_ms,
            ready.diagnostics.last_recovery_duration_ms
        );

        let acknowledged = recovery.acknowledge();
        assert!(!acknowledged.notice_pending);
    }
}
