import { createPortal } from "react-dom";
import { Component, useEffect, useState } from "react";
import type { ErrorInfo, ReactNode } from "react";

type ErrorBoundaryProps = {
  children: ReactNode;
};

type ErrorBoundaryState = {
  error: Error | null;
};

function toError(value: unknown, fallback: string) {
  if (value instanceof Error) {
    return value;
  }
  if (typeof value === "string" && value.trim()) {
    return new Error(value);
  }
  return new Error(fallback);
}

function ErrorScreen({ error, onRetry }: { error: Error; onRetry: () => void }) {
  return (
    <main
      data-tauri-drag-region="deep"
      className="grid h-full min-h-[24rem] place-items-center overflow-auto bg-canvas p-6 text-ink"
    >
      <section
        role="alert"
        className="w-full max-w-xl rounded-2xl border border-red-500/30 bg-panel-strong p-6 shadow-soft"
      >
        <div className="text-xs font-semibold uppercase tracking-[0.24em] text-red-300">
          Interface interrupted
        </div>
        <h1 className="mt-3 text-xl font-semibold">The audio controls stopped rendering.</h1>
        <p className="mt-2 text-sm leading-6 text-ink-muted">
          The audio engine may still be running. Retry the interface first. If it does not
          recover, reload the interface without changing the mixer hardware.
        </p>
        <pre className="mt-4 max-h-32 overflow-auto whitespace-pre-wrap rounded-lg bg-black/40 p-3 text-xs text-red-200">
          {error.message}
        </pre>
        <div className="mt-5 flex flex-wrap gap-3">
          <button
            type="button"
            onClick={onRetry}
            className="h-10 rounded-lg border border-emerald-400/50 bg-emerald-400/15 px-4 text-sm font-semibold text-emerald-100 hover:bg-emerald-400/25"
          >
            Try again
          </button>
          <button
            type="button"
            onClick={() => window.location.reload()}
            className="h-10 rounded-lg border border-zinc-700 bg-white/5 px-4 text-sm font-semibold text-ink hover:bg-white/10"
          >
            Reload interface
          </button>
        </div>
      </section>
    </main>
  );
}

function GlobalErrorNotice({ error, onDismiss }: { error: Error; onDismiss: () => void }) {
  const status = document.getElementById("mixer-notices");
  const notice = (
    <aside role="alert" className="notice failure">
      <span className="truncate" title={error.message}>
        Interface error · {error.message}
      </span>
      <button type="button" onClick={onDismiss}>
        Dismiss
      </button>
      <button type="button" onClick={() => window.location.reload()}>
        Reload interface
      </button>
    </aside>
  );
  // A failure during boot can precede the mixer window.
  return status ? (
    createPortal(notice, status)
  ) : (
    <div className="fixed inset-x-24 top-1 z-[110] bg-zinc-950 text-xs">{notice}</div>
  );
}

class ReactErrorBoundary extends Component<ErrorBoundaryProps, ErrorBoundaryState> {
  state: ErrorBoundaryState = { error: null };

  static getDerivedStateFromError(error: unknown): ErrorBoundaryState {
    return { error: toError(error, "Unknown render error") };
  }

  componentDidCatch(error: Error, info: ErrorInfo) {
    // Reveal the recovery actions even if the first render failed before App mounted.
    document.dispatchEvent(new CustomEvent("mixer:startup", { detail: { ready: true } }));
    console.error("React render failure", error, info.componentStack);
  }

  render() {
    if (this.state.error) {
      return (
        <ErrorScreen error={this.state.error} onRetry={() => this.setState({ error: null })} />
      );
    }
    return this.props.children;
  }
}

export function AppErrorBoundary({ children }: ErrorBoundaryProps) {
  const [globalError, setGlobalError] = useState<Error | null>(null);

  useEffect(() => {
    const handleError = (event: ErrorEvent) => {
      setGlobalError(toError(event.error ?? event.message, "Unknown window error"));
    };
    const handleRejection = (event: PromiseRejectionEvent) => {
      setGlobalError(toError(event.reason, "Unhandled asynchronous error"));
    };

    window.addEventListener("error", handleError);
    window.addEventListener("unhandledrejection", handleRejection);
    return () => {
      window.removeEventListener("error", handleError);
      window.removeEventListener("unhandledrejection", handleRejection);
    };
  }, []);

  return (
    <>
      <ReactErrorBoundary>{children}</ReactErrorBoundary>
      {globalError ? (
        <GlobalErrorNotice error={globalError} onDismiss={() => setGlobalError(null)} />
      ) : null}
    </>
  );
}
