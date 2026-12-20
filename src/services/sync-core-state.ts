import { useEngineStore } from "@/features/engine/stores/engine-store";
import { useLinkingStore } from "@/features/linking/stores/linking-store";
import { useMuteGroupsStore } from "@/features/mute-groups/stores/mute-groups-store";
import { useRoutingStore } from "@/features/routing/stores/routing-store";
import { appQueryClient } from "@/provider";
import { fetchEngineState } from "./api/engine";
import { fetchLinkingSnapshot } from "./api/linking";
import { fetchMuteGroupsSnapshot } from "./api/mute-groups";
import { fetchRoutingSnapshot } from "./api/routing";

const coreQueryKeys = [
  "engine-state",
  "routing-snapshot",
  "linking-snapshot",
  "mute-groups-snapshot",
] as const;

export async function cancelCoreQueries(): Promise<void> {
  await Promise.all(
    coreQueryKeys.map((key) =>
      appQueryClient.cancelQueries({ queryKey: [key], exact: true }),
    ),
  );
}

export async function syncCoreState(): Promise<void> {
  // Ignore the results of reads started before a profile/session switch. Tauri
  // invocations cannot be aborted, but Query can prevent their late responses
  // from replacing the newly recalled controls in its cache.
  await cancelCoreQueries();
  const [engine, routing, linking, muteGroups] = await Promise.all([
    fetchEngineState(),
    fetchRoutingSnapshot(),
    fetchLinkingSnapshot(),
    fetchMuteGroupsSnapshot(),
  ]);

  useEngineStore.getState().setState(engine);
  useRoutingStore.getState().setSnapshot(routing);
  useLinkingStore.getState().setSnapshot(linking);
  useMuteGroupsStore.getState().setSnapshot(muteGroups);

  appQueryClient.setQueryData(["engine-state"], engine);
  appQueryClient.setQueryData(["routing-snapshot"], routing);
  appQueryClient.setQueryData(["linking-snapshot"], linking);
  appQueryClient.setQueryData(["mute-groups-snapshot"], muteGroups);
}
