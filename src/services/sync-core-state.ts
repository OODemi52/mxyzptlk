import { useEngineStore } from "@/features/engine/stores/engine-store";
import { useLinkingStore } from "@/features/linking/stores/linking-store";
import { useMuteGroupsStore } from "@/features/mute-groups/stores/mute-groups-store";
import { useRoutingStore } from "@/features/routing/stores/routing-store";
import { appQueryClient } from "@/provider";
import { fetchEngineState } from "./api/engine";
import { fetchLinkingSnapshot } from "./api/linking";
import { fetchMuteGroupsSnapshot } from "./api/mute-groups";
import { fetchRoutingSnapshot } from "./api/routing";
import { beginMixRecovery, setMixSyncRequired } from "./latest-write";

const coreQueryKeys = [
  "engine-state",
  "routing-snapshot",
  "linking-snapshot",
  "mute-groups-snapshot",
] as const;

export async function cancelCoreQueries(): Promise<void> {
  await Promise.all(
    coreQueryKeys.map((key) => appQueryClient.cancelQueries({ queryKey: [key], exact: true })),
  );
}

function readSnapshots() {
  // A transient IPC failure can be retried. Never repeat the command itself.
  const read = async <T>(request: () => Promise<T>) => {
    try {
      return await request();
    } catch {
      return request();
    }
  };
  return Promise.all([
    read(fetchEngineState),
    read(fetchRoutingSnapshot),
    read(fetchLinkingSnapshot),
    read(fetchMuteGroupsSnapshot),
  ]);
}

async function readWithDeadline() {
  // Don't hold the transaction open indefinitely if the webview loses a
  // reply. Only the winner of this race can publish to the mixer stores.
  let timer: ReturnType<typeof setTimeout> | undefined;
  const timeout = new Promise<never>((_, reject) => {
    timer = setTimeout(() => reject(new Error("Mixer refresh timed out.")), 2_000);
  });
  try {
    return await Promise.race([readSnapshots(), timeout]);
  } finally {
    clearTimeout(timer);
  }
}

export async function syncCoreState(stillCurrent?: () => boolean): Promise<void> {
  // Ignore the results of reads started before a profile/session switch. Tauri
  // invocations cannot be aborted, but Query can prevent their late responses
  // from replacing the newly recalled controls in its cache.
  await cancelCoreQueries();
  const [engine, routing, linking, muteGroups] = await readWithDeadline();
  if (stillCurrent && !stillCurrent()) return;
  if (!engine || !routing || !linking || !muteGroups) {
    throw new Error("Incomplete mix snapshot.");
  }

  useEngineStore.getState().setState(engine);
  useRoutingStore.getState().setSnapshot(routing);
  useLinkingStore.getState().setSnapshot(linking);
  useMuteGroupsStore.getState().setSnapshot(muteGroups);

  appQueryClient.setQueryData(["engine-state"], engine);
  appQueryClient.setQueryData(["routing-snapshot"], routing);
  appQueryClient.setQueryData(["linking-snapshot"], linking);
  appQueryClient.setQueryData(["mute-groups-snapshot"], muteGroups);
  setMixSyncRequired(false);
}

export async function retryMixSync(): Promise<void> {
  const current = await beginMixRecovery();
  if (current()) await syncCoreState(current);
}
