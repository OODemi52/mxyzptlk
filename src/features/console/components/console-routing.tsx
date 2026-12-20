import { useEffect } from "react";
import { Tabs } from "@heroui/react";
import { useRoutingStore } from "@/features/routing/stores/routing-store";
import { useSelectionStore } from "@/features/selection/stores/selection-store";
import { OutputMeters } from "../meters/output-meters";
import { InputPatch } from "../routing/input-patch";
import { SendTaps } from "../routing/send-taps";
import { useConsoleStore, type ConsoleRoutingTab } from "../stores/console-store";
import "../routing/routing.css";

const tabs = [
  ["inputs", "Input patch"],
  ["taps", "Bus taps"],
  ["outputs", "Outputs"],
] as const;
function selectChannel(index: number) {
  useSelectionStore.getState().setSelectedTarget({ kind: "channel", index });
}

export function ConsoleRouting() {
  const active = useConsoleStore((store) => store.activeRoutingTab);
  const setActive = useConsoleStore((store) => store.setActiveRoutingTab);
  const target = useSelectionStore((store) => store.selectedTarget);
  const snapshot = useRoutingStore((store) => store.snapshot);
  const last = useRoutingStore((store) => store.selectedChannelIndex);
  const count = snapshot?.channel_routes.length ?? 0;
  const index = target.kind === "channel" ? target.index : last;
  const channel = index >= 0 && index < count ? index : 0;
  useEffect(() => {
    if (channel !== last) useRoutingStore.getState().setSelectedChannelIndex(channel);
  }, [channel, last]);

  if (!snapshot) return <p>Waiting for routing…</p>;
  return (
    <div className="screen-tabs">
      <Tabs
        aria-label="Routing pages"
        selectedKey={active}
        onSelectionChange={(key) => setActive(key as ConsoleRoutingTab)}
        className="flex h-full min-h-0 flex-col"
      >
        <Tabs.ListContainer className="shrink-0">
          <Tabs.List className="screen-tab-list">
            {tabs.map(([id, label]) => (
              <Tabs.Tab key={id} id={id} className="screen-tab">
                {label}
              </Tabs.Tab>
            ))}
          </Tabs.List>
        </Tabs.ListContainer>
        <Tabs.Panel id="inputs" className="min-h-0 flex-1 overflow-hidden">
          <InputPatch snapshot={snapshot} channel={channel} select={selectChannel} />
        </Tabs.Panel>
        <Tabs.Panel id="taps" className="min-h-0 flex-1 overflow-hidden">
          <SendTaps snapshot={snapshot} channel={channel} select={selectChannel} />
        </Tabs.Panel>
        <Tabs.Panel id="outputs" className="min-h-0 flex-1 overflow-hidden">
          <OutputMeters expanded />
        </Tabs.Panel>
      </Tabs>
    </div>
  );
}
