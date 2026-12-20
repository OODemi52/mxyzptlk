import { useRef, useState } from "react";
import { Button, Card } from "@heroui/react";
import { useMutation, useQueryClient } from "@tanstack/react-query";

import { useAudioIoState } from "@/features/audio-devices/hooks/use-audio-io-state";
import {
  describeCommandError,
  useCommandStatusStore,
} from "@/features/status/stores/command-status-store";
import { startRecording, stopRecording } from "@/services/api/recording";
import { recordingDuration, recordingLabel, recordingSize } from "../format";
import {
  RECORDING_SESSIONS_KEY,
  RECORDING_STATUS_KEY,
  useRecordingStatus,
} from "../hooks/use-recording-status";
import { RecordingSessions } from "./recording-sessions";
import { useRecordingStore } from "../stores/recording-store";
import { usePlaybackStatus } from "../hooks/use-playback-status";
import { PlaybackControls } from "./playback-controls";
import { ExportControls } from "./export-controls";

type RecordingAction = { kind: "start"; name: string; folder: string | null } | { kind: "stop" };

export function RecordingPage() {
  const client = useQueryClient();
  const { data: status, error: statusError, isLoading } = useRecordingStatus();
  const { data: playback, error: playbackError } = usePlaybackStatus();
  const { data: audio } = useAudioIoState();
  const inputChannels = audio?.input_channels ?? 0;
  const name = useRecordingStore((store) => store.name);
  const setName = useRecordingStore((store) => store.setName);
  const folder = useRecordingStore((store) => store.folder);
  const setFolder = useRecordingStore((store) => store.setFolder);
  const [folderInput, setFolderInput] = useState(folder ?? "");
  const busyRef = useRef(false);
  const active = !!(status?.recording || status?.finishing);
  const inputReady =
    audio?.input_status === "running" &&
    !!audio.selected_input_device_id &&
    inputChannels > 0 &&
    inputChannels <= 64;
  const recordingRate =
    active || status?.session_path ? status.sample_rate : audio?.input_sample_rate;
  const recordingChannels = active || status?.session_path ? status.channels : inputChannels;
  const mutation = useMutation({
    mutationFn: (action: RecordingAction) =>
      action.kind === "start" ? startRecording(action.name, action.folder) : stopRecording(),
    onSuccess: async (next) => {
      await client.cancelQueries({ queryKey: RECORDING_STATUS_KEY, exact: true });
      client.setQueryData(RECORDING_STATUS_KEY, next);
      void client.invalidateQueries({ queryKey: RECORDING_SESSIONS_KEY });
    },
    onError: (error) => {
      useCommandStatusStore.getState().show(`Recording: ${describeCommandError(error)}`);
      void client.invalidateQueries({ queryKey: RECORDING_STATUS_KEY });
    },
  });
  const run = async (action: RecordingAction) => {
    if (busyRef.current) return;
    busyRef.current = true;
    try {
      await mutation.mutateAsync(action);
    } catch {
      // Keep the failure in the mutation so it remains visible in the console.
    } finally {
      busyRef.current = false;
    }
  };
  const error = mutation.error?.message ?? statusError?.message ?? status?.error;

  if (playback?.active) {
    return (
      <Card className="flex h-full min-h-0 w-full flex-col gap-3 overflow-auto bg-white/5 p-3">
        <PlaybackControls key={playback.session_path} status={playback} />
        <RecordingSessions folder={folder} />
      </Card>
    );
  }

  return (
    <Card className="flex h-full min-h-0 w-full flex-col gap-3 overflow-auto bg-white/5 p-3">
      <div className="flex shrink-0 items-start justify-between gap-3">
        <div className="min-w-0">
          <div className="text-xs font-semibold uppercase tracking-[0.14em] text-ink">
            Multitrack recording
          </div>
          <p className="mt-1 text-xs text-ink-muted">Inputs before processing and faders.</p>
        </div>
        <div className="max-w-[48%] shrink-0 text-right">
          <div
            className={`text-xs font-semibold ${status?.error ? "text-amber-300" : active ? "text-red-300" : "text-ink"}`}
          >
            {isLoading ? "Checking recorder…" : recordingLabel(status)}
          </div>
          <div className="mt-1 text-lg font-semibold tabular-nums text-ink">
            {recordingDuration(status?.frames ?? 0, status?.sample_rate ?? 0)}
          </div>
        </div>
      </div>

      <div className="grid shrink-0 grid-cols-[minmax(0,1fr)_auto] items-end gap-2">
        <label className="grid min-w-0 gap-1 text-[0.65rem] text-ink-muted">
          Session name
          <input
            value={active ? (status?.name ?? name) : name}
            maxLength={64}
            disabled={active || mutation.isPending}
            className="h-9 min-w-0 rounded-md border border-zinc-700 bg-zinc-950 px-3 text-sm text-ink outline-none focus:border-amber-300/70 focus:ring-2 focus:ring-amber-300/20 disabled:opacity-60"
            onChange={(event) => setName(event.target.value)}
          />
        </label>
        {active ? (
          <Button
            size="sm"
            className="h-9 bg-red-700 font-semibold text-white"
            isDisabled={mutation.isPending || status?.finishing}
            onPress={() => {
              void run({ kind: "stop" });
            }}
          >
            {status?.finishing ? "Finishing…" : "Stop recording"}
          </Button>
        ) : (
          <Button
            size="sm"
            className="h-9 bg-red-700 font-semibold text-white"
            isDisabled={
              mutation.isPending ||
              !status ||
              !playback ||
              !!playbackError ||
              !inputReady ||
              !name.trim()
            }
            onPress={() => {
              const nextFolder = folderInput.trim() || null;
              setFolder(nextFolder);
              void run({ kind: "start", name: name.trim(), folder: nextFolder });
            }}
          >
            {mutation.isPending ? "Starting…" : "Record inputs"}
          </Button>
        )}
        <label className="grid min-w-0 gap-1 text-[0.65rem] text-ink-muted">
          Existing folder · blank for default
          <input
            value={folderInput}
            placeholder={status?.default_folder ?? "Default recording folder"}
            title={folderInput || status?.default_folder}
            disabled={active || mutation.isPending}
            className="h-9 min-w-0 rounded-md border border-zinc-700 bg-zinc-950 px-3 text-xs text-ink outline-none placeholder:text-zinc-400 focus:border-amber-300/70 focus:ring-2 focus:ring-amber-300/20 disabled:opacity-60"
            onChange={(event) => setFolderInput(event.target.value)}
            onBlur={() => setFolder(folderInput.trim() || null)}
            onKeyDown={(event) => {
              if (event.key === "Enter") setFolder(folderInput.trim() || null);
            }}
          />
        </label>
        <Button
          size="sm"
          variant="outline"
          className="h-9"
          isDisabled={active || mutation.isPending}
          onPress={() => setFolder(folderInput.trim() || null)}
        >
          Show sessions
        </Button>
      </div>

      <div className="shrink-0 text-[0.65rem] text-ink-muted">
        {active || status?.session_path ? (
          <span>
            {status.channels} tracks · {(status.sample_rate / 1000).toFixed(1)} kHz ·{" "}
            {recordingSize(status.frames, status.channels)} audio (estimated)
          </span>
        ) : inputReady ? (
          <span>
            {inputChannels} input tracks · {((audio?.input_sample_rate ?? 0) / 1000).toFixed(1)} kHz
          </span>
        ) : (
          <span className="text-amber-200">
            Choose a running X32 input in Setup before recording. Program output is not required.
          </span>
        )}
        <span className="block">
          {recordingRate && (inputReady || active)
            ? `About ${recordingSize(recordingRate * 3600, recordingChannels)} per hour. `
            : ""}
          Check free space before a service.
        </span>
      </div>

      {error && (
        <p className="shrink-0 break-words text-xs text-red-300" role="alert">
          {error}
        </p>
      )}
      {playbackError && (
        <p className="shrink-0 break-words text-xs text-red-300" role="alert">
          {playbackError.message}
        </p>
      )}
      <ExportControls canExport={false} />
      <RecordingSessions folder={folder} />
    </Card>
  );
}
