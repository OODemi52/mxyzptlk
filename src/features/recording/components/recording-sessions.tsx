import { useMemo, useRef } from "react";
import { Button } from "@heroui/react";
import { useMutation, useQuery, useQueryClient } from "@tanstack/react-query";

import {
  listRecordingSessions,
  openRecordingSession,
  recoverRecordingSession,
} from "@/services/api/recording";
import { canRecoverRecording, canRemixRecording, recordingDuration, recordingSize } from "../format";
import { RECORDING_SESSIONS_KEY, useRecordingStatus } from "../hooks/use-recording-status";
import type { RecordingSession } from "../types";
import { useRecordingStore } from "../stores/recording-store";
import { usePlaybackActions } from "../hooks/use-playback-actions";
import { usePlaybackStatus } from "../hooks/use-playback-status";
import { useConsoleStore } from "@/features/console/stores/console-store";
import { describeCommandError, useCommandStatusStore } from "@/features/status/stores/command-status-store";

const EMPTY_SESSIONS: RecordingSession[] = [];

type SessionAction = { kind: "open" | "recover"; session: RecordingSession };

export function RecordingSessions({ folder: requestedFolder }: { folder?: string | null }) {
  const savedFolder = useRecordingStore((store) => store.folder);
  const folder = requestedFolder === undefined ? savedFolder : requestedFolder;
  const client = useQueryClient();
  const busyRef = useRef(false);
  const { data: status } = useRecordingStatus();
  const { data: playback } = usePlaybackStatus();
  const playbackActions = usePlaybackActions();
  const sessions = useQuery({
    queryKey: [...RECORDING_SESSIONS_KEY, folder],
    queryFn: () => listRecordingSessions(folder),
    retry: false,
    staleTime: 3_000,
  });
  const data = sessions.data ?? EMPTY_SESSIONS;
  const sorted = useMemo(
    () => [...data].sort((left, right) => right.created_at_epoch_ms - left.created_at_epoch_ms),
    [data],
  );
  const action = useMutation({
    mutationFn: async ({ kind, session }: SessionAction) => {
      if (kind === "open") {
        await openRecordingSession(session.path);
      } else {
        await recoverRecordingSession(session.path);
      }
    },
    onSuccess: (_result, { kind }) => {
      if (kind === "recover") {
        void client.invalidateQueries({ queryKey: RECORDING_SESSIONS_KEY });
      }
    },
    onError: (error) => useCommandStatusStore.getState().show(`Recording session: ${describeCommandError(error)}`),
  });

  const run = async (next: SessionAction) => {
    if (busyRef.current || playbackActions.pending) return;
    if (next.kind === "recover" && !window.confirm(
      `Finalize the captured audio in “${next.session.name}”? Missing audio cannot be recovered.`,
    )) return;
    busyRef.current = true;
    try {
      await action.mutateAsync(next);
    } catch {
      // The mutation retains the error for a visible, retryable message below.
    } finally {
      busyRef.current = false;
    }
  };
  const remix = async (session: RecordingSession) => {
    if (busyRef.current || playbackActions.pending || !canRemixRecording(session, status)) return;
    if (!window.confirm(
      `Open “${session.name}” for remixing? This disconnects live input and silences the program output. Playback opens paused in monitor-only mode. Current remix settings are saved before switching sessions.`,
    )) return;
    const success = await playbackActions.run({ kind: "open", path: session.path });
    if (success) {
      const navigation = useConsoleStore.getState();
      if (navigation.activeMode !== "utility") navigation.toggleMode("utility");
    }
  };
  const busy = action.isPending || playbackActions.pending;
  const error = playbackActions.error ?? action.error ?? sessions.error;

  return (
    <div className="flex min-h-0 flex-1 flex-col gap-2">
      <div className="flex shrink-0 items-center justify-between gap-2">
        <div className="min-w-0">
          <div className="text-[0.65rem] font-semibold uppercase tracking-[0.2em] text-ink">
            Recorded sessions
          </div>
          <div className="truncate text-[0.65rem] text-ink-muted" title={folder ?? status?.default_folder}>
            {folder ?? status?.default_folder ?? "Default recording folder"}
          </div>
        </div>
        <Button
          size="sm" variant="outline"
          isDisabled={sessions.isFetching || busy}
          onPress={() => { void sessions.refetch(); }}
        >
          Refresh
        </Button>
      </div>
      <div className="min-h-24 flex-1 overflow-auto rounded-lg border border-zinc-800 bg-zinc-950/55 p-1.5">
        {sessions.isLoading ? (
          <p className="p-3 text-xs text-ink-muted">Loading sessions…</p>
        ) : sorted.length === 0 ? (
          <p className="p-3 text-xs text-ink-muted">
            {sessions.error ? "Sessions could not be read. Check the folder and try again." : "No recorded sessions in this folder yet."}
          </p>
        ) : (
          <div className="grid gap-1">
            {sorted.map((session) => {
              const active = session.path === status?.session_path && (status.recording || status.finishing);
              const frames = active ? status.frames : session.frames;
              const label = active
                ? status.finishing ? "Finishing" : "Recording"
                : session.state === "complete" ? "Complete"
                  : session.recovered ? "Recovered (partial)" : "Needs recovery";
              return (
                <div key={session.path} className="flex items-center gap-3 rounded-md border border-zinc-800 px-3 py-2">
                  <div className="min-w-0 flex-1">
                    <div className="truncate text-xs font-semibold text-ink" title={session.name}>{session.name}</div>
                    <div className="mt-1 flex flex-wrap gap-x-3 gap-y-1 text-[0.65rem] tabular-nums text-ink-muted">
                      <span>{new Date(session.created_at_epoch_ms).toLocaleString()}</span>
                      <span>{session.channels} tracks</span>
                      <span>{recordingDuration(frames, session.sample_rate)}</span>
                      <span>{recordingSize(frames, session.channels)}</span>
                      <span className={active ? "text-red-300" : session.state === "complete" ? "text-emerald-300" : "text-amber-300"}>
                        {label}
                      </span>
                    </div>
                    {session.error && <p className="mt-1 break-words text-[0.65rem] text-amber-200">{session.error}</p>}
                  </div>
                  <div className="flex shrink-0 flex-wrap gap-2">
                    {(session.state === "complete" || session.recovered) && (
                      <Button
                        size="sm" variant="outline"
                        isDisabled={busy || !playback || !canRemixRecording(session, status)}
                        onPress={() => { void remix(session); }}
                      >
                        Remix
                      </Button>
                    )}
                    {session.state !== "complete" && !session.recovered && !active && (
                      <Button
                        size="sm" variant="outline"
                        isDisabled={busy || !canRecoverRecording(session, status)}
                        onPress={() => { void run({ kind: "recover", session }); }}
                      >
                        Recover
                      </Button>
                    )}
                    <Button
                      size="sm" variant="outline" isDisabled={busy}
                      onPress={() => { void run({ kind: "open", session }); }}
                    >
                      Open folder
                    </Button>
                  </div>
                </div>
              );
            })}
          </div>
        )}
      </div>
      {error && <p className="shrink-0 break-words text-xs text-red-300" role="alert">{error.message}</p>}
    </div>
  );
}
