import type { Tone } from "@/features/presets/model";
import type { EffectSettings, EffectKind } from "@/features/engine/types";
import { invokeTauri } from "./_client";

export function setEffectSettings(effect: EffectSettings) {
  return invokeTauri("set_effect_settings", { effect });
}

export function prepareEffectBus(effect: EffectKind, busIndex: number) {
  return invokeTauri("prepare_effect_bus", { effect, busIndex });
}

export function applyEffectTone(expected: EffectSettings, change: Tone) {
  return invokeTauri("apply_effect_tone", {
    expected,
    change: { effect: change.effect, settings: change.settings },
  });
}
