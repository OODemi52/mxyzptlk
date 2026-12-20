import { useMemo, useRef } from "react";
import { Button } from "@heroui/react";
import { useMutation, useQuery, useQueryClient } from "@tanstack/react-query";
import {
  FolderOpenIcon,
  HeadphonesIcon,
  InfoIcon,
  WrenchIcon,
} from "@phosphor-icons/react/dist/ssr";

import { ActionDialog } from "@/components/ui/actions/action-dialog";
import { closeDialog, menuRef, showDialog, type ActionMenu } from "@/components/ui/actions/menu";
import {
  LibraryConfirmation,
  LibraryMenuButton,
} from "@/features/console/components/library-actions";
import {
  listRecordingSessions,
  openRecordingSession,
  recoverRecordingSession,
} from "@/services/api/recording";
import {
  canRecoverRecording,
  canRemixRecording,
  recordingDuration,
  recordingSize,
} from "../format";
import {
  RECORDING_SESSIONS_KEY,
  RECORDING_STATUS_KEY,
  useRecordingStatus,
} from "../hooks/use-recording-status";
import type { PlaybackStatus, RecordingSession, RecordingStatus } from "../types";
import { useRecordingStore } from "../stores/recording-store";
import { usePlaybackActions } from "../hooks/use-playback-actions";
import { PLAYBACK_STATUS_KEY, usePlaybackStatus } from "../hooks/use-playback-status";
import { useConsoleStore } from "@/features/console/stores/console-store";
import {
  describeCommandError,
  useCommandStatusStore,
} from "@/features/status/stores/command-status-store";

const EMPTY_SESSIONS: RecordingSession[] = [];
const sessionTime = new Intl.DateTimeFormat(undefined, { dateStyle: "short", timeStyle: "short" });

function sessionDate(ms: number, compact = false) {
  const date = new Date(ms);
  if (!Number.isFinite(date.getTime())) return "Unknown date";
  return compact ? sessionTime.format(date) : date.toLocaleString();
}

type SessionAction = { kind: "open" | "recover"; session: RecordingSession };

function sessionActions(
  session: RecordingSession,
  status?: RecordingStatus,
  playback?: PlaybackStatus,
) {
  const isOpen = !!playback?.active && playback.session_path === session.path;
  return {
    isOpen,
    remix: !!playback && !isOpen && canRemixRecording(session, status),
    recover: !!playback && !playback.active && canRecoverRecording(session, status),
  };
}

function showTransport() {
  const navigation = useConsoleStore.getState();
  if (navigation.activeMode !== "utility") navigation.toggleMode("utility");
  requestAnimationFrame(() =>
    document.getElementById("remix-playback")?.scrollIntoView({ block: "start" }),
  );
}

export function RecordingSessions({ folder: requestedFolder }: { folder?: string | null }) {
  const savedFolder = useRecordingStore((store) => store.folder);
  const folder = requestedFolder === undefined ? savedFolder : requestedFolder;
  const client = useQueryClient();
  const busyRef = useRef(false);
  const recordingQuery = useRecordingStatus();
  const playbackQuery = usePlaybackStatus();
  const status = recordingQuery.isSuccess ? recordingQuery.data : undefined;
  const playback = playbackQuery.isSuccess ? playbackQuery.data : undefined;
  const playbackActions = usePlaybackActions();
  const key = [...RECORDING_SESSIONS_KEY, folder];
  const sessions = useQuery({
    queryKey: key,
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
    onError: (error) =>
      useCommandStatusStore.getState().show(`Recording session: ${describeCommandError(error)}`),
  });

  // A recording can start, finish or switch while a menu or confirmation
  // is open. Use the current cached status when committing that action.
  const current = (session: RecordingSession) => {
    if (busyRef.current || playbackActions.pending) return false;
    if (useRecordingStore.getState().folder !== savedFolder) return false;
    const latest = client.getQueryState<RecordingSession[]>(key);
    return (
      latest?.status === "success" &&
      !!latest.data?.some(
        (item) =>
          item.path === session.path &&
          item.created_at_epoch_ms === session.created_at_epoch_ms &&
          item.state === session.state &&
          item.recovered === session.recovered &&
          item.frames === session.frames,
      )
    );
  };
  const latestActions = (session: RecordingSession) => {
    const recorder = client.getQueryState<RecordingStatus>(RECORDING_STATUS_KEY);
    const transport = client.getQueryState<PlaybackStatus>(PLAYBACK_STATUS_KEY);
    return sessionActions(
      session,
      recorder?.status === "success" ? recorder.data : undefined,
      transport?.status === "success" ? transport.data : undefined,
    );
  };
  const run = async (next: SessionAction) => {
    if (!current(next.session)) return;
    busyRef.current = true;
    try {
      await action.mutateAsync(next);
    } catch {
      // The mutation retains the error for a visible, retryable message below.
    } finally {
      busyRef.current = false;
    }
  };
  const recover = (session: RecordingSession) => {
    if (!current(session) || !latestActions(session).recover) return;
    showDialog(
      <LibraryConfirmation
        title={`Recover “${session.name}”?`}
        detail="This finalizes the audio captured before the interruption. Missing audio cannot be recovered."
        valid={() => current(session) && latestActions(session).recover}
        action="Recover"
        onConfirm={() => void run({ kind: "recover", session })}
      />,
    );
  };
  const remix = (session: RecordingSession) => {
    if (!current(session)) return;
    const latest = latestActions(session);
    if (latest.isOpen) return showTransport();
    if (!latest.remix) return;
    showDialog(
      <LibraryConfirmation
        title={`Open “${session.name}” for remixing?`}
        detail="This disconnects live input and silences Program. Playback opens paused in monitor-only mode. The current remix is saved before switching sessions."
        valid={() => current(session) && latestActions(session).remix}
        action="Open remix"
        onConfirm={async () => {
          const success = await playbackActions.run({ kind: "open", path: session.path });
          if (success) showTransport();
        }}
      />,
    );
  };
  const sessionMenu = (session: RecordingSession): ActionMenu => {
    const available = latestActions(session);
    const items: ActionMenu["items"] = [
      {
        label: "Open folder",
        icon: FolderOpenIcon,
        run: () => void run({ kind: "open", session }),
      },
      {
        label: "Session details…",
        icon: InfoIcon,
        run: () =>
          showDialog(
            <ActionDialog title={session.name} detail={sessionDate(session.created_at_epoch_ms)}>
              <p>
                {session.channels} tracks · {session.sample_rate.toLocaleString()} Hz
              </p>
              <p className="select-text">{session.path}</p>
              {session.error && <p role="alert">{session.error}</p>}
              <footer>
                <button type="button" onClick={closeDialog}>
                  Done
                </button>
              </footer>
            </ActionDialog>,
          ),
      },
    ];
    if (session.state === "complete" || session.recovered) {
      items.push({
        label: available.isOpen ? "Show playback controls" : "Open remix…",
        icon: HeadphonesIcon,
        description: available.isOpen ? undefined : "Disconnect live input and open paused.",
        divider: true,
        disabled: !available.isOpen && !available.remix,
        run: () => {
          if (available.isOpen) {
            if (latestActions(session).isOpen) showTransport();
          } else remix(session);
        },
      });
    } else if (!(session.path === status?.session_path && (status.recording || status.finishing))) {
      items.push({
        label: "Recover session…",
        icon: WrenchIcon,
        divider: true,
        disabled: !available.recover,
        run: () => recover(session),
      });
    }
    return {
      title: session.name,
      detail: `Recorded session · ${sessionDate(session.created_at_epoch_ms)}`,
      valid: () => current(session),
      items,
    };
  };
  const busy = action.isPending || playbackActions.pending || sessions.isError;
  const error =
    playbackActions.error ??
    action.error ??
    sessions.error ??
    recordingQuery.error ??
    playbackQuery.error;

  return (
    <div className="flex min-h-0 flex-1 flex-col gap-2">
      <div className="flex shrink-0 items-center justify-between gap-2">
        <div className="min-w-0">
          <div className="text-[0.65rem] font-semibold uppercase tracking-[0.2em] text-ink">
            Recorded sessions
          </div>
          <div
            className="truncate text-[0.65rem] text-ink-muted"
            title={folder ?? status?.default_folder}
          >
            {folder ?? status?.default_folder ?? "Default recording folder"}
          </div>
        </div>
        <Button
          size="sm"
          variant="outline"
          isDisabled={sessions.isFetching || action.isPending || playbackActions.pending}
          onPress={() => {
            void sessions.refetch();
          }}
        >
          Refresh
        </Button>
      </div>
      <div className="min-h-24 flex-1 overflow-auto rounded-lg border border-zinc-800 bg-zinc-950/55 p-1.5">
        {sessions.isLoading ? (
          <p className="p-3 text-xs text-ink-muted">Loading sessions…</p>
        ) : sorted.length === 0 ? (
          <p className="p-3 text-xs text-ink-muted">
            {sessions.error
              ? "Sessions could not be read. Check the folder and try again."
              : "No recorded sessions in this folder yet."}
          </p>
        ) : (
          <div className="grid gap-1">
            {sorted.map((session) => {
              const available = sessionActions(session, status, playback);
              const active =
                session.path === status?.session_path && (status.recording || status.finishing);
              const frames = active ? status.frames : session.frames;
              const label = active
                ? status.finishing
                  ? "Finishing"
                  : "Recording"
                : session.state === "complete"
                  ? "Complete"
                  : session.recovered
                    ? "Recovered (partial)"
                    : "Needs recovery";
              return (
                <div
                  key={session.path}
                  className="session-row"
                  ref={menuRef(() => (busy ? null : sessionMenu(session)))}
                >
                  <div className="min-w-0 flex-1">
                    <div className="flex items-center justify-between gap-2">
                      <span
                        className="truncate text-xs font-semibold text-ink"
                        title={session.name}
                      >
                        {session.name}
                      </span>
                      <span
                        className={`shrink-0 text-[0.65rem] ${active ? "text-red-300" : session.state === "complete" ? "text-emerald-300" : "text-amber-300"}`}
                      >
                        {label}
                      </span>
                    </div>
                    <div className="mt-1 flex flex-wrap gap-x-2 gap-y-1 text-[0.65rem] tabular-nums text-ink-muted">
                      <span>{sessionDate(session.created_at_epoch_ms, true)}</span>
                      <span>{session.channels} tracks</span>
                      <span>{recordingDuration(frames, session.sample_rate)}</span>
                      <span>{recordingSize(frames, session.channels)}</span>
                    </div>
                    {session.error && (
                      <p className="mt-1 break-words text-[0.65rem] text-amber-200">
                        {session.error}
                      </p>
                    )}
                  </div>
                  <div className="session-row-actions">
                    {(session.state === "complete" || session.recovered) && (
                      <Button
                        size="sm"
                        variant="outline"
                        isDisabled={busy || (!available.isOpen && !available.remix)}
                        onPress={() => remix(session)}
                      >
                        {available.isOpen ? "Playback" : "Remix"}
                      </Button>
                    )}
                    {session.state !== "complete" && !session.recovered && !active && (
                      <Button
                        size="sm"
                        variant="outline"
                        isDisabled={busy || !available.recover}
                        onPress={() => recover(session)}
                      >
                        Recover
                      </Button>
                    )}
                    <Button
                      size="sm"
                      variant="outline"
                      isDisabled={busy}
                      onPress={() => {
                        void run({ kind: "open", session });
                      }}
                    >
                      Open folder
                    </Button>
                    <LibraryMenuButton
                      name={session.name}
                      disabled={busy}
                      build={() => sessionMenu(session)}
                    />
                  </div>
                </div>
              );
            })}
          </div>
        )}
      </div>
      {error && (
        <p className="shrink-0 break-words text-xs text-red-300" role="alert">
          {error.message}
        </p>
      )}
    </div>
  );
}
