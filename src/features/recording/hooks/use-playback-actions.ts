import { useRef } from "react";
import { useMutation, useQueryClient } from "@tanstack/react-query";

import {
  openRecordingPlayback,
  returnToLiveInput,
  saveRecordingMix,
  seekRecordingPlayback,
  setPlaybackProgram,
  setRecordingPlayback,
} from "@/services/api/recording";
import { runMixTransaction } from "@/services/mix-transaction";
import {
  describeCommandError,
  useCommandStatusStore,
} from "@/features/status/stores/command-status-store";
import type { PlaybackStatus } from "../types";
import { PLAYBACK_STATUS_KEY } from "./use-playback-status";

type PlaybackAction =
  | { kind: "open"; path: string }
  | { kind: "play"; playing: boolean }
  | { kind: "restart" }
  | {
      kind: "seek";
      seconds: number;
      loopStartSeconds: number | null;
      loopEndSeconds: number | null;
    }
  | { kind: "program"; enabled: boolean }
  | { kind: "live" }
  | { kind: "save" };

export function usePlaybackActions() {
  const client = useQueryClient();
  const busyRef = useRef(false);
  const mutation = useMutation({
    mutationFn: async (action: PlaybackAction) => {
      const stopPlayback =
        action.kind === "live" ||
        (action.kind === "play" && !action.playing) ||
        (action.kind === "program" && !action.enabled);
      await runMixTransaction(
        async () => {
          let next: PlaybackStatus | null = null;
          switch (action.kind) {
            case "open":
              next = await openRecordingPlayback(action.path);
              break;
            case "play":
              next = await setRecordingPlayback(action.playing);
              break;
            case "restart":
              await seekRecordingPlayback(0, null, null);
              next = await setRecordingPlayback(true);
              break;
            case "seek":
              next = await seekRecordingPlayback(
                action.seconds,
                action.loopStartSeconds,
                action.loopEndSeconds,
              );
              break;
            case "program":
              next = await setPlaybackProgram(action.enabled);
              break;
            case "live":
              next = await returnToLiveInput();
              break;
            case "save":
              await saveRecordingMix();
              break;
          }
          // Ignore a status read begun before this operation. The next poll will
          // reflect the new source/mode, rather than briefly restoring stale UI.
          await client.cancelQueries({ queryKey: PLAYBACK_STATUS_KEY, exact: true });
          if (next) client.setQueryData(PLAYBACK_STATUS_KEY, next);
        },
        { stopPlayback },
      );
    },
    onError: (error) => {
      // Returning live may succeed even if saving the remix fails. Keep that
      // failure visible after its transport controls have unmounted.
      useCommandStatusStore.getState().show(`Playback: ${describeCommandError(error)}`);
    },
    onSettled: async () => {
      await Promise.all([
        client.invalidateQueries({ queryKey: PLAYBACK_STATUS_KEY }),
        client.invalidateQueries({ queryKey: ["audio-io-state"] }),
      ]);
    },
  });

  const run = async (action: PlaybackAction): Promise<boolean> => {
    if (busyRef.current) return false;
    busyRef.current = true;
    try {
      await mutation.mutateAsync(action);
      return true;
    } catch {
      // The mutation retains the error for the transport/session list.
      return false;
    } finally {
      busyRef.current = false;
    }
  };

  return {
    run,
    pending: mutation.isPending,
    error: mutation.error,
    saved: mutation.isSuccess && mutation.variables?.kind === "save",
  };
}
