import { invokeTauri } from "./_client";
import type { SignalSnapshot } from "@/features/meter/types/meter";

export async function fetchSignalSnapshot(): Promise<SignalSnapshot> {
  return invokeTauri("get_signal_snapshot", null);
}
