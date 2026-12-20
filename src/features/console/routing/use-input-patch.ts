import { useSyncExternalStore } from "react";
import { create } from "zustand";
import { useInputDeviceStore } from "@/features/audio-devices/stores/input-device-store";
import { samePatch } from "@/features/routing/input-patch";
import { useRoutingStore } from "@/features/routing/stores/routing-store";
import type { ChannelSource } from "@/features/routing/types";
import {
  describeCommandError,
  useCommandStatusStore,
} from "@/features/status/stores/command-status-store";
import { applyInputPatch } from "@/services/api/routing";
import { areWritesPaused, mixRevision, subscribeMixChanges } from "@/services/latest-write";
import { runMixTransaction } from "@/services/mix-transaction";

type Draft = {
  original: ChannelSource[];
  proposed: ChannelSource[];
  device: string | null;
  revision: number;
};

// A local, unsaved draft survives a trip to the fader bank. A device change,
// source edit or mix recall invalidates the preview before it can be committed.
const useSession = create<{ draft: Draft | null; pending: boolean; review: boolean }>(() => ({
  draft: null,
  pending: false,
  review: false,
}));

// A routing preset enters the normal review flow. Never overwrite another draft.
export function stagePresetPatch(proposed: ChannelSource[]) {
  const { draft, pending } = useSession.getState();
  const live = useRoutingStore.getState().snapshot?.channel_sources;
  const device = useInputDeviceStore.getState();
  if (!live || live.length !== proposed.length)
    return "This preset uses a different number of inputs.";
  if (pending || areWritesPaused() || device.isChanging)
    return "Wait for the mixer to finish changing.";
  if (draft) return "Finish or discard your existing patch in Routing first.";
  if (samePatch(proposed, live)) return "These inputs already match the live patch.";
  useSession.setState({
    draft: { original: live, proposed, revision: mixRevision(), device: device.selectedDeviceId },
    review: true,
  });
  return null;
}

function matches(draft: Draft, sources: ChannelSource[], revision: number, device: string | null) {
  return (
    draft.revision === revision && draft.device === device && samePatch(draft.original, sources)
  );
}

async function apply(draft: Draft) {
  const session = useSession.getState();
  const live = useRoutingStore.getState().snapshot?.channel_sources;
  if (
    session.pending ||
    session.draft !== draft ||
    areWritesPaused() ||
    !live ||
    !matches(draft, live, mixRevision(), useInputDeviceStore.getState().selectedDeviceId)
  )
    return;
  useSession.setState({ pending: true });
  let applied = false;
  try {
    await runMixTransaction(async () => {
      const device = useInputDeviceStore.getState();
      if (device.isChanging || draft.device !== device.selectedDeviceId)
        throw new Error("Input device changed. Review the patch again.");
      await applyInputPatch(draft.original, draft.proposed);
      applied = true;
    });
  } catch (error) {
    useCommandStatusStore.getState().show("Input patch · " + describeCommandError(error));
  } finally {
    useSession.setState({
      draft: applied ? null : { ...draft, revision: mixRevision() },
      pending: false,
      review: false,
    });
  }
}

export function useInputPatch(live: ChannelSource[]) {
  const { draft, pending, review } = useSession();
  const device = useInputDeviceStore((s) => s.selectedDeviceId);
  const revision = useSyncExternalStore(subscribeMixChanges, mixRevision);
  const stale = !!draft && !pending && !matches(draft, live, revision, device);
  const discard = () => {
    if (!useSession.getState().pending && useSession.getState().draft === draft)
      useSession.setState({ draft: null, review: false });
  };
  const stage = (proposed: ChannelSource[]) => {
    if (
      stale ||
      pending ||
      useSession.getState().pending ||
      areWritesPaused() ||
      useSession.getState().draft !== draft ||
      mixRevision() !== revision ||
      useInputDeviceStore.getState().selectedDeviceId !== device
    )
      return;
    const original = draft?.original ?? live;
    useSession.setState({
      draft: samePatch(proposed, original) ? null : { original, proposed, revision, device },
    });
  };
  return {
    original: draft?.original ?? live,
    sources: draft?.proposed ?? live,
    pending,
    stale,
    stage,
    discard,
    review,
    setReview: (review: boolean) => useSession.setState({ review }),
    applyChanges: () => {
      if (draft && !stale) void apply(draft);
    },
  };
}
