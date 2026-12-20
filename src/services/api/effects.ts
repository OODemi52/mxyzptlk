import type { EffectSettings, EffectKind } from "@/features/engine/types";
import { invokeTauri } from "./_client";

export function setEffectSettings(effect: EffectSettings) {
  return invokeTauri("set_effect_settings", { effect });
}

export function prepareEffectBus(effect: EffectKind, busIndex: number) {
  return invokeTauri("prepare_effect_bus", { effect, busIndex });
}
