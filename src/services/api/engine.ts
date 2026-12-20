import type { Processing } from "@/features/presets/model";
import type { StripTarget } from "@/features/routing/types";
import { invokeTauri } from "./_client";
import type { EngineStateSnapshot } from "@/features/engine/types";
import type { MeterView } from "@/features/meter/types/meter";

export async function fetchEngineState(): Promise<EngineStateSnapshot> {
  return invokeTauri("get_engine_state", null);
}

export async function setMeterView(view: MeterView): Promise<void> {
  await invokeTauri("set_meter_view", { view });
}

export async function setRtaTarget(
  kind: "none" | "channel" | "bus" | "master",
  index?: number,
): Promise<void> {
  await invokeTauri("set_rta_target", { kind, index });
}

export function applyProcessing(target: StripTarget, expected: Processing, change: Processing) {
  return invokeTauri("apply_processing", { target, expected, change });
}
