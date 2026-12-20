import { requestMainRoute } from "@/features/actions/main-route";
import { menuRef } from "@/components/ui/actions/menu";
import { AppSelect } from "@/components/ui/app-select";
import { LedButton } from "@/components/ui/button/led-button";
import { inspectStrip } from "@/features/actions/navigation";
import { requestSendTap, sendMenu } from "@/features/actions/send-menu";
import { stripMenu } from "@/features/actions/strip-menu";
import { formatSendLevel } from "@/features/routing/send-level";
import {
  getBusDisplayName,
  getChannelDisplayName,
  getSendIdentity,
} from "@/features/routing/strip-identity";
import { getSendTapPointLabel, SEND_TAP_POINTS } from "@/features/routing/tap-points";
import type { RoutingSnapshot } from "@/features/routing/types";
import { BANK_SIZE, BankKeys } from "../components/bank-keys";
import { useConsoleStore } from "../stores/console-store";

export function SendTaps({
  snapshot,
  channel,
  select,
}: {
  snapshot: RoutingSnapshot;
  channel: number;
  select: (index: number) => void;
}) {
  const { channel_routes: routes, buses } = snapshot;
  const source = routes[channel];
  const peer = useConsoleStore((s) => s.sendPeerIndex);
  const setPeer = useConsoleStore((s) => s.setSendPeerIndex);
  const bank = peer < buses.length ? Math.floor(peer / BANK_SIZE) : 0;
  const start = bank * BANK_SIZE;
  if (!source) return <p>No channel available.</p>;

  return (
    <div className="routing-matrix">
      <div className="flex items-center gap-2">
        <span className="screen-caption">Source</span>
        <AppSelect
          ariaLabel="Routing channel"
          compact
          className="min-w-0 flex-1"
          value={String(channel)}
          placeholder="Select channel"
          options={routes.map((route, index) => {
            const label = "CH " + (index + 1) + " · " + getChannelDisplayName(route, index);
            return { id: String(index), label, textValue: label };
          })}
          onChange={(id) => {
            if (id !== null) select(Number(id));
          }}
        />
        <div
          className="contents"
          ref={menuRef(() => stripMenu({ kind: "channel", index: channel }))}
        >
          <LedButton
            isToggle
            isLit={source.to_master}
            led="green"
            size="sm"
            onPress={() => requestMainRoute({ kind: "channel", index: channel }, !source.to_master)}
          >
            Channel → LR
          </LedButton>
        </div>
      </div>
      <div className="flex items-center justify-between">
        <span className="screen-caption">Bus tap points</span>
        <BankKeys
          bank={bank}
          count={buses.length}
          onChange={(index) => setPeer(index * BANK_SIZE)}
        />
      </div>
      <div className="routing-rows">
        {buses.slice(start, start + BANK_SIZE).map((bus) => {
          const send = source.sends[bus.id];
          const name = getBusDisplayName(bus, bus.id);
          const { title, custom } = getSendIdentity("bus", bus.id, name);
          return (
            <div key={bus.id} role="group" aria-label={title}>
              <div className="contents" ref={menuRef(() => sendMenu(channel, bus.id))}>
                <button
                  type="button"
                  className="tap-destination"
                  title={title}
                  aria-label={"Inspect send to " + title}
                  onClick={() => {
                    inspectStrip({ kind: "channel", index: channel }, "sends");
                    setPeer(bus.id);
                  }}
                >
                  <span className="truncate" data-bus={custom ? bus.id + 1 : undefined}>
                    {name}
                  </span>
                  <small data-on={!!send?.enabled}>
                    {send?.enabled ? formatSendLevel(send.level) : "Off"}
                  </small>
                </button>
                {SEND_TAP_POINTS.map((tap) => (
                  <LedButton
                    key={tap}
                    size="sm"
                    isToggle
                    isLit={send?.tap_point === tap}
                    led="amber"
                    isDisabled={!send}
                    onPress={() => requestSendTap(channel, bus.id, tap)}
                  >
                    {getSendTapPointLabel(tap)}
                  </LedButton>
                ))}
              </div>
              <div
                className="contents"
                ref={menuRef(() => stripMenu({ kind: "bus", index: bus.id }))}
              >
                <LedButton
                  isToggle
                  isLit={bus.to_master}
                  led="green"
                  size="sm"
                  aria-label={title + " to Main LR"}
                  onPress={() => requestMainRoute({ kind: "bus", index: bus.id }, !bus.to_master)}
                >
                  LR
                </LedButton>
              </div>
            </div>
          );
        })}
      </div>
    </div>
  );
}
