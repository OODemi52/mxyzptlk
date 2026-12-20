import { useConsoleStore } from "@/features/console/stores/console-store";
import { useEngineStore } from "@/features/engine/stores/engine-store";
import type { EffectKind, EffectSettings, Effects } from "@/features/engine/types";
import {
  describeCommandError,
  useCommandStatusStore,
} from "@/features/status/stores/command-status-store";
import { setEffectSettings } from "@/services/api/effects";
import { fetchEngineState } from "@/services/api/engine";
import { areWritesPaused, writeLatest } from "@/services/latest-write";
import { patchReverb } from "../reverb";
import { names, patchTimeEffect, type EffectPatch } from "../rack";

const revisions = { reverb: 0, delay: 0, chorus: 0 };

function publish(kind: EffectKind, settings: Effects[EffectKind]) {
  const store = useEngineStore.getState();
  if (store.state) store.setState({ ...store.state, [kind]: settings });
}

function updateSlot(kind: EffectKind, patch: EffectPatch) {
  if (areWritesPaused()) return;
  const state = useEngineStore.getState().state;
  if (!state?.[kind] || !state.buses.length) return;
  const count = state.buses.length;
  const effect: EffectSettings =
    kind === "reverb"
      ? { kind, settings: patchReverb(state.reverb, patch, count) }
      : patchTimeEffect(state, kind, patch, count);
  const change = ++revisions[kind];
  publish(kind, effect.settings);

  // A complete settings snapshot per slot keeps rapid gestures coherent, even
  // when the operator switches to another effect during a pending write.
  writeLatest(
    "effects:" + kind,
    async () => {
      await setEffectSettings(effect);
      if (change === revisions[kind]) publish(kind, effect.settings);
    },
    async (error) => {
      const recoveryRevision = revisions[kind];
      useCommandStatusStore.getState().show(names[kind] + " · " + describeCommandError(error));
      try {
        const authoritative = await fetchEngineState();
        if (revisions[kind] === recoveryRevision) publish(kind, authoritative[kind]);
      } catch (refreshError) {
        useCommandStatusStore
          .getState()
          .show("Could not refresh " + kind + " · " + describeCommandError(refreshError));
      }
    },
  );
}

export function useEffectSlot() {
  const kind = useConsoleStore((s) => s.activeEffect);
  const settings = useEngineStore((store) => store.state?.[kind]);
  return { kind, settings, update: (patch: EffectPatch) => updateSlot(kind, patch) };
}
