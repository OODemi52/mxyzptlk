import { useRef } from "react";
import { Button } from "@heroui/react";
import { useMutation, useQueryClient } from "@tanstack/react-query";

import {
  cancelRecordingExport,
  exportRecordingMix,
  openRecordingExport,
} from "@/services/api/recording";
import { runMixTransaction } from "@/services/mix-transaction";
import {
  describeCommandError,
  useCommandStatusStore,
} from "@/features/status/stores/command-status-store";
import { exportLabel, exportProgress, recordingDuration } from "../format";
import { EXPORT_STATUS_KEY, useExportStatus } from "../hooks/use-export-status";
import type { ExportStatus } from "../types";

type ExportAction = { kind: "start" } | { kind: "cancel" } | { kind: "open"; path: string };

export function ExportControls({
  canExport = true,
  sessionPath,
}: {
  canExport?: boolean;
  sessionPath?: string | null;
}) {
  const client = useQueryClient();
  const { data: status, error: statusError } = useExportStatus();
  const busyRef = useRef(false);
  const mutation = useMutation({
    mutationFn: async (action: ExportAction) => {
      const publish = async (next: ExportStatus) => {
        await client.cancelQueries({ queryKey: EXPORT_STATUS_KEY, exact: true });
        client.setQueryData(EXPORT_STATUS_KEY, next);
      };
      if (action.kind === "start") {
        await runMixTransaction(async () => {
          await publish(await exportRecordingMix());
        });
      } else if (action.kind === "cancel") {
        await publish(await cancelRecordingExport());
      } else {
        await openRecordingExport(action.path);
      }
    },
    onError: (error) =>
      useCommandStatusStore.getState().show(`Export: ${describeCommandError(error)}`),
    onSettled: () => client.invalidateQueries({ queryKey: EXPORT_STATUS_KEY }),
  });
  const run = async (action: ExportAction) => {
    if (busyRef.current) return;
    busyRef.current = true;
    try {
      await mutation.mutateAsync(action);
    } catch {
      // Keep the action error visible; a failed export never stops the mixer.
    } finally {
      busyRef.current = false;
    }
  };
  const active = !!(status?.exporting || status?.cancelling);
  const progress = exportProgress(status);
  const otherSession = !!(
    sessionPath &&
    status?.session_path &&
    sessionPath !== status.session_path
  );
  const error = mutation.error?.message ?? statusError?.message ?? status?.error;

  if (!canExport && !active && !status?.output_path && !error) return null;

  return (
    <div className="grid min-w-0 shrink-0 grid-cols-1 gap-2 rounded-md border border-zinc-800 bg-zinc-950/55 p-2">
      <div className="flex flex-wrap items-center justify-between gap-2">
        <div className="min-w-0">
          <div className="text-xs font-semibold text-ink">
            {exportLabel(status)}
            {otherSession ? " · another session" : ""}
          </div>
          {status?.output_path && (
            <div
              className="max-w-72 truncate text-[0.65rem] text-ink-muted"
              title={status.output_path}
            >
              {status.output_path}
            </div>
          )}
        </div>
        <div className="flex flex-wrap gap-2">
          {canExport && !active && (
            <Button
              size="sm"
              variant="outline"
              isDisabled={mutation.isPending || !status || !!statusError}
              onPress={() => {
                void run({ kind: "start" });
              }}
            >
              Export current mix
            </Button>
          )}
          {active && (
            <Button
              size="sm"
              variant="outline"
              isDisabled={mutation.isPending || status?.cancelling}
              onPress={() => {
                void run({ kind: "cancel" });
              }}
            >
              {status?.cancelling ? "Cancelling…" : "Cancel export"}
            </Button>
          )}
          {status?.output_path && !active && (
            <Button
              size="sm"
              variant="outline"
              isDisabled={mutation.isPending}
              onPress={() => {
                if (status.output_path) void run({ kind: "open", path: status.output_path });
              }}
            >
              Open export
            </Button>
          )}
        </div>
      </div>
      {status?.total_frames ? (
        <div className="grid grid-cols-[minmax(0,1fr)_auto] items-center gap-2">
          <div
            role="progressbar"
            aria-label="Stereo export progress"
            aria-valuenow={Math.round(progress * 100)}
            aria-valuemin={0}
            aria-valuemax={100}
            className="h-1.5 overflow-hidden rounded-sm bg-zinc-800"
          >
            <div className="h-full bg-amber-400" style={{ width: `${progress * 100}%` }} />
          </div>
          <span className="w-9 text-right text-xs tabular-nums text-ink">
            {Math.floor(progress * 100)}%
          </span>
          <div className="col-span-2 text-[0.65rem] tabular-nums text-ink-muted">
            {recordingDuration(status.frames, status.sample_rate)} /{" "}
            {recordingDuration(status.total_frames, status.sample_rate)}
            {status.files > 0 &&
              ` · ${status.files} stereo WAV ${status.files === 1 ? "file" : "files"}`}
          </div>
        </div>
      ) : null}
      {canExport && (
        <p className="text-[0.65rem] text-ink-muted">
          Exports the full recording with the current mix, including at least 2 s for effect tails.
          The 32-bit float stereo WAV files go in a new folder. Original tracks and live audio stay
          unchanged.
        </p>
      )}
      {error && (
        <p className="break-words text-xs text-red-300" role="alert">
          {error}
        </p>
      )}
    </div>
  );
}
