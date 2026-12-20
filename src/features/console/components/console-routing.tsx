import { useEffect } from "react";
import { BANK_SIZE, BankKeys } from "./bank-keys";
import { useConsoleStore } from "../stores/console-store";
import { getChannelDisplayName } from "@/features/routing/strip-identity";

import { useEngineStore } from "@/features/engine/stores/engine-store";
import { useSelectionStore } from "@/features/selection/stores/selection-store";
import { getSendTapPointLabel, SEND_TAP_POINTS } from "@/features/routing/tap-points";
import { useRoutingSync } from "@/features/routing/hooks/use-routing-sync";
import { useRoutingStore } from "@/features/routing/stores/routing-store";
import { LedButton } from "@/components/ui/button/led-button";
import { AppSelect } from "@/components/ui/app-select";

export function ConsoleRouting() {
  const { isLoading, error } = useRoutingSync();
  const config = useEngineStore((store) => store.state?.configuration ?? null);
  const selectedTarget = useSelectionStore((store) => store.selectedTarget);
  const snapshot = useRoutingStore((store) => store.snapshot);
  const selectedChannelIndex = useRoutingStore((store) => store.selectedChannelIndex);
  const setSelectedChannelIndex = useRoutingStore((store) => store.setSelectedChannelIndex);
  const setRouteToMaster = useRoutingStore((store) => store.setRouteToMaster);
  const setSendTapPoint = useRoutingStore((store) => store.setSendTapPoint);
  const setBusToMaster = useRoutingStore((store) => store.setBusToMaster);

  useEffect(() => {
    if (selectedTarget.kind === "channel") {
      setSelectedChannelIndex(selectedTarget.index);
    }
  }, [selectedTarget, setSelectedChannelIndex]);

  const channelCount = config?.channel_count ?? snapshot?.channel_routes.length ?? 0;
  const safeChannelIndex =
    channelCount > 0 ? Math.min(Math.max(selectedChannelIndex, 0), channelCount - 1) : 0;

  useEffect(() => {
    if (channelCount > 0 && safeChannelIndex !== selectedChannelIndex) {
      setSelectedChannelIndex(safeChannelIndex);
    }
  }, [channelCount, safeChannelIndex, selectedChannelIndex, setSelectedChannelIndex]);

  const channelRoute = snapshot?.channel_routes[safeChannelIndex] ?? null;
  const buses = snapshot?.buses ?? [];

  const peer = useConsoleStore((s) => s.sendPeerIndex);
  const select = useConsoleStore((s) => s.setSendPeerIndex);
  const bank = peer < buses.length ? Math.floor(peer / BANK_SIZE) : 0;
  const start = bank * BANK_SIZE;
  if (error) return <p role="alert">Failed to load routing.</p>;
  if (isLoading) return <p>Loading routing…</p>;

  return (
    <div className="routing-matrix">
      <div className="flex items-center gap-2">
        <span className="screen-caption">Source</span>
        <AppSelect
          ariaLabel="Routing channel"
          compact
          className="min-w-0 flex-1"
          value={channelCount ? String(safeChannelIndex) : null}
          options={Array.from({ length: channelCount }, (_, index) => {
            const name = getChannelDisplayName(snapshot?.channel_routes[index], index);
            return { id: String(index), label: name, textValue: name };
          })}
          placeholder="Select channel"
          isDisabled={!channelCount}
          onChange={(next) => {
            if (next === null) return;
            const index = Number(next);
            setSelectedChannelIndex(index);
            useSelectionStore.getState().setSelectedTarget({ kind: "channel", index });
          }}
        />
        <LedButton
          isToggle
          isLit={channelRoute?.to_master}
          led="green"
          size="sm"
          isDisabled={!channelRoute}
          onPress={() => setRouteToMaster(safeChannelIndex, !channelRoute?.to_master)}
        >
          Channel → LR
        </LedButton>
      </div>
      <div className="flex items-center justify-between">
        <span className="screen-caption">Bus tap points</span>
        <BankKeys
          bank={bank}
          count={buses.length}
          onChange={(index) => select(index * BANK_SIZE)}
        />
      </div>
      <div className="routing-rows">
        {buses.slice(start, start + BANK_SIZE).map((bus) => {
          const send = channelRoute?.sends[bus.id];
          return (
            <div key={bus.id} role="group" aria-label={bus.name}>
              <span className="truncate" title={bus.name}>
                {bus.name}
              </span>
              {SEND_TAP_POINTS.map((tap) => (
                <LedButton
                  key={tap}
                  size="sm"
                  isToggle
                  isLit={send?.tap_point === tap}
                  led="amber"
                  isDisabled={!send}
                  onPress={() => setSendTapPoint(safeChannelIndex, bus.id, tap)}
                >
                  {getSendTapPointLabel(tap)}
                </LedButton>
              ))}
              <LedButton
                isToggle
                isLit={bus.to_master}
                led="green"
                size="sm"
                aria-label={`${bus.name} to Main LR`}
                onPress={() => setBusToMaster(bus.id, !bus.to_master)}
              >
                LR
              </LedButton>
            </div>
          );
        })}
      </div>
    </div>
  );
}
