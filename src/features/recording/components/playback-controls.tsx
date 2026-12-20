import { useState } from "react";
import { reviewChange } from "@/components/ui/actions/menu";
import { appQueryClient } from "@/provider";
import { PLAYBACK_STATUS_KEY } from "../hooks/use-playback-status";
import { Button } from "@heroui/react";

import { useAudioIoState } from "@/features/audio-devices/hooks/use-audio-io-state";
import { useConsoleStore } from "@/features/console/stores/console-store";
import { clampPlaybackPosition, isPlaybackLoopValid, playbackLabel, playbackTime } from "../format";
import { usePlaybackActions } from "../hooks/use-playback-actions";
import type { PlaybackStatus } from "../types";
import { ExportControls } from "./export-controls";

export function PlaybackControls({ status }: { status: PlaybackStatus }) {
  const actions = usePlaybackActions();
  const { data: audio } = useAudioIoState();
  const [seekPosition, setSeekPosition] = useState<number | null>(null);
  const [loopStart, setLoopStart] = useState<number | null>(null);
  const [loopEnd, setLoopEnd] = useState<number | null>(null);
  const position = clampPlaybackPosition(
    seekPosition ?? status.position_seconds,
    status.duration_seconds,
  );
  const start = loopStart ?? status.loop_start_seconds;
  const end = loopEnd ?? status.loop_end_seconds;
  const loopEnabled = status.loop_start_seconds !== null && status.loop_end_seconds !== null;
  const loopValid = isPlaybackLoopValid(start, end, status.duration_seconds);
  const atEnd = status.position_seconds >= status.duration_seconds;
  const error = actions.error?.message ?? status.error;
  const sameSession = () => {
    const latest = appQueryClient.getQueryData<PlaybackStatus>(PLAYBACK_STATUS_KEY);
    return (
      latest?.active &&
      latest.session_path === status.session_path &&
      latest.program_enabled === status.program_enabled
    );
  };

  const seek = async (seconds: number) => {
    const next = clampPlaybackPosition(seconds, status.duration_seconds);
    setSeekPosition(next);
    await actions.run({
      kind: "seek",
      seconds: next,
      loopStartSeconds: status.loop_start_seconds,
      loopEndSeconds: status.loop_end_seconds,
    });
    setSeekPosition(null);
  };

  return (
    <div id="remix-playback" className="grid min-w-0 shrink-0 grid-cols-1 gap-3">
      <div className="flex items-start justify-between gap-3">
        <div className="min-w-0">
          <div className="text-xs font-semibold uppercase tracking-[0.14em] text-ink">
            Remix playback
          </div>
          <div
            className="mt-1 truncate text-sm font-semibold text-ink"
            title={status.name ?? undefined}
          >
            {status.name ?? "Recorded session"}
          </div>
        </div>
        <div
          className={`shrink-0 text-right text-xs font-semibold ${status.program_enabled ? "text-red-300" : "text-amber-300"}`}
        >
          {playbackLabel(status)}
          <div className="mt-1 text-lg leading-tight tabular-nums text-ink">
            {playbackTime(position)} / {playbackTime(status.duration_seconds)}
          </div>
        </div>
      </div>

      <p className="text-xs text-ink-muted">
        Live input is disconnected. Remixing leaves the original tracks intact.
        {!status.program_enabled && " Program output is silent. Playback goes to Monitor only."}
      </p>

      <div className="flex flex-wrap items-center gap-2">
        {(["home", "effects"] as const).map((tab) => (
          <Button
            key={tab}
            size="sm"
            variant="outline"
            onPress={() => {
              useConsoleStore.getState().setActiveTab(tab);
            }}
          >
            {tab === "home" ? "Mixer controls" : "Effects"}
          </Button>
        ))}
        <span className="text-[0.65rem] text-ink-muted">
          Playback continues. Return via Recorder.
        </span>
      </div>

      <label className="grid gap-2 text-[0.65rem] text-ink-muted">
        Playback position
        <input
          type="range"
          min={0}
          max={Math.max(0.01, status.duration_seconds)}
          step={0.1}
          value={position}
          aria-valuetext={playbackTime(position)}
          disabled={actions.pending || status.duration_seconds <= 0}
          className="h-4 w-full cursor-pointer accent-amber-400 disabled:cursor-default disabled:opacity-50"
          onChange={(event) => setSeekPosition(event.currentTarget.valueAsNumber)}
          onPointerUp={(event) => {
            void seek(event.currentTarget.valueAsNumber);
          }}
          onPointerCancel={() => setSeekPosition(null)}
          onKeyUp={(event) => {
            if (
              [
                "ArrowLeft",
                "ArrowRight",
                "ArrowUp",
                "ArrowDown",
                "Home",
                "End",
                "PageUp",
                "PageDown",
              ].includes(event.key)
            ) {
              void seek(event.currentTarget.valueAsNumber);
            }
          }}
          onBlur={() => {
            if (seekPosition !== null && !actions.pending) void seek(seekPosition);
          }}
        />
      </label>

      <div className="flex flex-wrap gap-2">
        <Button
          size="sm"
          className="h-9 bg-amber-400 font-semibold text-black"
          isDisabled={actions.pending || status.duration_seconds <= 0}
          onPress={() => {
            void actions.run(
              !status.playing && atEnd
                ? { kind: "restart" }
                : { kind: "play", playing: !status.playing },
            );
          }}
        >
          {status.playing ? "Pause" : atEnd ? "Play from start" : "Play"}
        </Button>
        <Button
          size="sm"
          variant="outline"
          className="h-9"
          isDisabled={actions.pending}
          onPress={() => {
            void seek(0);
          }}
        >
          Start
        </Button>
        <Button
          size="sm"
          variant="outline"
          className="h-9"
          isDisabled={actions.pending}
          onPress={() => {
            void actions.run({ kind: "save" });
          }}
        >
          Save remix
        </Button>
        <Button
          size="sm"
          variant="outline"
          className="h-9"
          isDisabled={actions.pending}
          onPress={async () => {
            if (
              (await reviewChange({
                title: "Return to the live mix?",
                detail: status.name ?? undefined,
                message:
                  "Your remix settings will be saved first. If saving fails, live input will still be restored and the error will be shown.",
                accept: "Return to Live",
              })) &&
              sameSession()
            ) {
              void actions.run({ kind: "live" });
            }
          }}
        >
          Return to Live
        </Button>
        <Button
          size="sm"
          className={`h-9 font-semibold ${status.program_enabled ? "bg-red-700 text-white" : "bg-zinc-800 text-ink"}`}
          isDisabled={actions.pending}
          onPress={async () => {
            if (
              !status.program_enabled &&
              (!(await reviewChange({
                title: "Send recorded playback to Program?",
                detail: status.name ?? undefined,
                message:
                  "Everyone listening to Program will hear the recorded mix when playback runs.",
                accept: "Enable Program",
              })) ||
                !sameSession())
            )
              return;
            void actions.run({ kind: "program", enabled: !status.program_enabled });
          }}
        >
          {status.program_enabled ? "Program on · switch to monitor only" : "Enable program output"}
        </Button>
      </div>

      <div className="flex flex-wrap items-center gap-2 rounded-md border border-zinc-800 bg-zinc-950/55 p-2">
        <span className="text-[0.65rem] font-semibold text-ink">A–B loop</span>
        <Button
          size="sm"
          variant="outline"
          isDisabled={actions.pending}
          onPress={() => setLoopStart(status.position_seconds)}
        >
          Set A{start === null ? "" : ` · ${start.toFixed(1)} s`}
        </Button>
        <Button
          size="sm"
          variant="outline"
          isDisabled={actions.pending}
          onPress={() => setLoopEnd(status.position_seconds)}
        >
          Set B{end === null ? "" : ` · ${end.toFixed(1)} s`}
        </Button>
        <Button
          size="sm"
          variant="outline"
          isDisabled={actions.pending || !loopValid}
          onPress={() => {
            if (!loopValid || start === null || end === null) return;
            void actions.run({
              kind: "seek",
              seconds: start,
              loopStartSeconds: start,
              loopEndSeconds: end,
            });
          }}
        >
          Apply loop
        </Button>
        <Button
          size="sm"
          variant="outline"
          isDisabled={actions.pending || !loopEnabled}
          onPress={() => {
            void actions
              .run({
                kind: "seek",
                seconds: status.position_seconds,
                loopStartSeconds: null,
                loopEndSeconds: null,
              })
              .then((success) => {
                if (success) {
                  setLoopStart(null);
                  setLoopEnd(null);
                }
              });
          }}
        >
          Clear loop
        </Button>
        <span className={`text-[0.65rem] ${loopEnabled ? "text-amber-200" : "text-ink-muted"}`}>
          {loopEnabled ? "Loop active" : "Set A, then B at a later position."}
        </span>
      </div>

      {audio?.output_status !== "running" && (
        <p className="text-xs text-amber-200">
          Start Program Output in Setup to clock playback. Monitor-only mode keeps that output
          silent.
        </p>
      )}
      {!status.program_enabled && audio?.monitor_status !== "running" && (
        <p className="text-xs text-amber-200">
          Select and start your headphone Monitor Output in Setup to hear the remix.
        </p>
      )}
      {status.underflow_frames > 0 && (
        <p className="text-xs text-amber-200">
          Playback ran out of buffered audio for {status.underflow_frames.toLocaleString()} frames.
          Check disk performance; the recorded files are unchanged.
        </p>
      )}
      {actions.saved && (
        <p className="text-xs text-emerald-300">
          Remix saved separately. The original recording and live mix are unchanged.
        </p>
      )}
      {error && (
        <p className="break-words text-xs text-red-300" role="alert">
          {error}
        </p>
      )}
      <ExportControls sessionPath={status.session_path} />
    </div>
  );
}
