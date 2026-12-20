import {
  ClockCounterClockwiseIcon,
  FileTextIcon,
  FlagIcon,
  PulseIcon,
  QuestionIcon,
} from "@phosphor-icons/react/dist/ssr";
import { useRef, useState } from "react";

import { menuRef } from "@/components/ui/actions/menu";
import { clockTime, markDiagnostics } from "@/features/audio-devices/diagnostics";
import { useAudioIoState } from "@/features/audio-devices/hooks/use-audio-io-state";
import { useDiagnosticsStore } from "@/features/audio-devices/stores/diagnostics-store";
import { useEngineStore } from "@/features/engine/stores/engine-store";
import { useConsoleStore } from "../../stores/console-store";
import { EventHistory, Guide } from "./diagnostic-details";
import { DeviceRows, Counters } from "./diagnostic-readings";
import { SoundcheckReport } from "./soundcheck-report";
import "../diagnostics.css";

type Page = "overview" | "history" | "help" | "report";

export function Diagnostics() {
  const { data, error, refetch } = useAudioIoState();
  const blockSize = useEngineStore((s) => s.state?.configuration.block_size);
  const state = useDiagnosticsStore();
  const [page, setPage] = useState<Page>("overview");
  const [marking, setMarking] = useState(false);
  const historyButton = useRef<HTMLButtonElement>(null);
  const helpButton = useRef<HTMLButtonElement>(null);
  const reportButton = useRef<HTMLButtonElement>(null);
  const open = useConsoleStore((s) => s.setActiveSetupTab);
  if (!data || error || state.unavailable)
    return (
      <div className="audio-check">
        {error || state.unavailable ? (
          <button type="button" onClick={() => void refetch()}>
            Audio status unavailable · Retry
          </button>
        ) : (
          <p>Checking audio…</p>
        )}
      </div>
    );
  const mark = async () => {
    if (marking) return;
    setMarking(true);
    try {
      // Ask for a current read so changes in the preceding poll interval
      // cannot be charged to the newly marked interval.
      const result = await refetch();
      if (result.isSuccess) useDiagnosticsStore.setState(markDiagnostics, true);
    } finally {
      setMarking(false);
    }
  };
  const chooseScope = (sinceMark: boolean) => useDiagnosticsStore.setState({ sinceMark });
  const toggle = (target: Page) => setPage(page === target ? "overview" : target);
  const back = () => {
    (page === "history"
      ? historyButton
      : page === "report"
        ? reportButton
        : helpButton
    ).current?.focus({ preventScroll: true });
    setPage("overview");
  };
  const checkMenu = menuRef(({ target }) => {
    const path = target.closest<HTMLElement>("[data-device-path]")?.dataset.devicePath;
    return {
      title: path ? path + " diagnostics" : "Audio diagnostics",
      items: [
        ...(path
          ? [{ label: "Configure " + path, run: () => open(path === "Input" ? "input" : "output") }]
          : []),
        { label: "Mark now", icon: FlagIcon, disabled: marking, run: () => void mark() },
        {
          label: "Session totals",
          checked: !state.sinceMark,
          run: () => {
            chooseScope(false);
            setPage("overview");
          },
        },
        {
          label: "Since mark",
          checked: state.sinceMark,
          disabled: !state.mark,
          run: () => {
            chooseScope(true);
            setPage("overview");
          },
        },
        {
          label: "Event history",
          divider: true,
          icon: ClockCounterClockwiseIcon,
          run: () => setPage("history"),
        },
        { label: "Reading diagnostics", icon: QuestionIcon, run: () => setPage("help") },
        { label: "Soundcheck report", icon: FileTextIcon, run: () => setPage("report") },
      ],
    };
  });
  return (
    <section
      ref={checkMenu}
      className="audio-check"
      data-page={page}
      onKeyDown={(event) => {
        if (event.key === "Escape" && page !== "overview") back();
      }}
    >
      <header className="diagnostic-toolbar">
        <PulseIcon className="diagnostic-pulse" aria-hidden="true" />
        <strong>{data.engine_sample_rate / 1000} kHz</strong>
        <span>{blockSize ?? "—"} frames</span>
        <span>{data.input_channels ?? 0} in</span>
        <div>
          <button
            ref={historyButton}
            type="button"
            aria-label="Event history"
            aria-pressed={page === "history"}
            onClick={() => toggle("history")}
            title="Event history"
          >
            <ClockCounterClockwiseIcon aria-hidden="true" />
            <span>History</span>
          </button>
          <button
            ref={reportButton}
            type="button"
            aria-label="Soundcheck report"
            aria-pressed={page === "report"}
            onClick={() => toggle("report")}
            title="Soundcheck report"
          >
            <FileTextIcon aria-hidden="true" />
            <span>Report</span>
          </button>
          <button
            ref={helpButton}
            type="button"
            aria-label="Reading diagnostics"
            aria-pressed={page === "help"}
            onClick={() => toggle("help")}
            title="Reading diagnostics"
          >
            <QuestionIcon aria-hidden="true" />
            <span>Guide</span>
          </button>
        </div>
      </header>
      {page === "overview" ? (
        <>
          <DeviceRows data={data} />
          <div className="diagnostic-period">
            <div role="group" aria-label="Counter interval">
              <button
                type="button"
                aria-pressed={!state.sinceMark}
                onClick={() => chooseScope(false)}
              >
                Session
              </button>
              <button
                type="button"
                aria-pressed={state.sinceMark}
                disabled={!state.mark}
                onClick={() => chooseScope(true)}
                title="Compare against the last mark"
              >
                {state.mark ? "Since " + clockTime(state.mark.at) : "Since mark"}
              </button>
            </div>
            <button
              type="button"
              className="mark-audio"
              disabled={marking}
              onClick={() => void mark()}
              title="Start a new comparison. Session totals and audio stay unchanged."
            >
              <FlagIcon aria-hidden="true" /> Mark now
            </button>
          </div>
          <Counters data={data} state={state} history={() => setPage("history")} />
        </>
      ) : (
        <>
          {page === "history" && <EventHistory state={state} />}
          {page === "report" && <SoundcheckReport state={state} blockSize={blockSize} />}
          {page === "help" && <Guide />}
          <button type="button" className="diagnostic-back" autoFocus onClick={back}>
            Back to diagnostics
          </button>
        </>
      )}
    </section>
  );
}
