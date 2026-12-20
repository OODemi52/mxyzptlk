import { invokeTauri } from "./_client";
import type { EngineStateSnapshot } from "@/features/engine/types";

export async function fetchEngineState(): Promise<EngineStateSnapshot> {
  return invokeTauri("get_engine_state", null);
}

export async function setRtaTarget(
  kind: "none" | "channel" | "bus" | "master",
  index?: number,
): Promise<void> {
  await invokeTauri("set_rta_target", { kind, index });
}
