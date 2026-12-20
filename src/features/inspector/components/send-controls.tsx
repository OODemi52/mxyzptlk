import { requestSendTap, sendMenu } from "@/features/actions/send-menu";
import { stripTitle } from "@/features/actions/navigation";
import { menuRef } from "@/components/ui/actions/menu";
import { useConsoleStore } from "@/features/console/stores/console-store";

import { AppSelect } from "@/components/ui/app-select";
import { LedButton } from "@/components/ui/button/led-button";
import { InputGainKnob } from "@/components/ui/knob/knob";
import { useSendOnFader } from "@/features/routing/hooks/use-send-on-fader";
import { enterSends, exitSends } from "@/features/routing/sends-on-faders";
import {
  formatSendLevel,
  SEND_MIN_DB,
  sendDbToLevel,
  sendLevelToDb,
} from "@/features/routing/send-level";
import {
  getBusDisplayName,
  getChannelDisplayName,
  getSendIdentity,
} from "@/features/routing/strip-identity";
import { useRoutingStore } from "@/features/routing/stores/routing-store";
import { getSendTapPointFullLabel, SEND_TAP_POINTS } from "@/features/routing/tap-points";
import type { SendTapPoint } from "@/features/routing/types";
import type { SelectionTarget } from "@/features/selection/stores/selection-store";

export function SendControls({ target }: { target: SelectionTarget }) {
  const routing = useRoutingStore((store) => store.snapshot);
  const peerIndex = useConsoleStore((s) => s.sendPeerIndex);
  const setPeerIndex = useConsoleStore((s) => s.setSendPeerIndex);
  const { active, canActivate } = useSendOnFader();
  const options =
    target.kind === "channel"
      ? (routing?.buses ?? []).map((bus, index) => ({
          id: String(index),
          label: getSendIdentity("bus", index, getBusDisplayName(bus, index)).title,
          textValue: getBusDisplayName(bus, index),
        }))
      : (routing?.channel_routes ?? []).map((route, index) => ({
          id: String(index),
          label: getSendIdentity("channel", index, getChannelDisplayName(route, index)).title,
          textValue: getChannelDisplayName(route, index),
        }));
  const safePeerIndex = peerIndex < options.length ? peerIndex : 0;
  const channelIndex = target.kind === "channel" ? target.index : safePeerIndex;
  const busIndex = target.kind === "bus" ? target.index : safePeerIndex;
  const send = routing?.channel_routes[channelIndex]?.sends[busIndex];
  const bus = routing?.buses[busIndex];

  if (target.kind === "master" || !send || !bus) {
    return (
      <p className="text-[0.75rem] text-ink-muted">Select a channel or bus to adjust its sends.</p>
    );
  }

  const maxDb = sendLevelToDb(bus.max_send_gain);

  return (
    <div ref={menuRef(() => sendMenu(channelIndex, busIndex))} className="control-deck">
      <div className="control-row">
        <div data-help="sendRoute" className="grid w-1/3 min-w-0 grid-cols-1 gap-2">
          <div className="text-[0.7rem] font-semibold uppercase tracking-[0.2em] text-ink-muted">
            {target.kind === "channel" ? "Send destination" : "Send source"}
          </div>
          <AppSelect
            ariaLabel={target.kind === "channel" ? "Send destination bus" : "Send source channel"}
            options={options}
            value={String(safePeerIndex)}
            placeholder="Select send"
            compact
            onChange={(value) => {
              if (value !== null) setPeerIndex(Number(value));
            }}
          />
        </div>
        <InputGainKnob
          key={channelIndex + ":" + busIndex}
          menu={() => sendMenu(channelIndex, busIndex)}
          control="send"
          detail={
            stripTitle({ kind: "channel", index: channelIndex }) +
            " → " +
            stripTitle({ kind: "bus", index: busIndex })
          }
          label="Send"
          value={Math.min(maxDb, sendLevelToDb(send.level))}
          min={SEND_MIN_DB}
          max={Math.max(SEND_MIN_DB + 0.5, maxDb)}
          step={0.5}
          isDisabled={maxDb <= SEND_MIN_DB}
          valueDisplay={() => formatSendLevel(send.level)}
          onChange={(db) =>
            useRoutingStore
              .getState()
              .setSendLevel(channelIndex, busIndex, sendDbToLevel(db, bus.max_send_gain))
          }
        />
        <div className="send-settings grid min-w-0 flex-1 gap-2">
          <div className="col-span-2" data-help="sendTap">
            <AppSelect
              ariaLabel="Send tap point"
              value={send.tap_point}
              options={SEND_TAP_POINTS.map((tap) => ({
                id: tap,
                label: getSendTapPointFullLabel(tap),
                textValue: getSendTapPointFullLabel(tap),
              }))}
              placeholder="Tap point"
              compact
              onChange={(value) => {
                if (value !== null) {
                  requestSendTap(channelIndex, busIndex, value as SendTapPoint);
                }
              }}
            />
          </div>
          <LedButton
            data-help="sendMute"
            isToggle
            isLit={!send.enabled}
            led="red"
            size="sm"
            className="h-7 px-3 text-[0.55rem] font-semibold uppercase tracking-[0.2em]"
            onPress={() =>
              useRoutingStore.getState().setSendEnabled(channelIndex, busIndex, !send.enabled)
            }
          >
            Send mute
          </LedButton>
          <LedButton
            data-help="sendsOnFader"
            isToggle
            isLit={active}
            led="amber"
            size="sm"
            isDisabled={!canActivate}
            className="h-7 px-3 text-[0.55rem] font-semibold uppercase tracking-[0.2em]"
            onPress={() => (active ? exitSends() : enterSends(safePeerIndex))}
          >
            {active ? "Exit sends" : "Sends on faders"}
          </LedButton>
        </div>
      </div>
      <p className="text-[0.65rem] text-ink-muted">
        {target.kind === "channel"
          ? "Bus faders control this channel’s sends while Sends on Faders is active."
          : "Channel faders control sends to this bus while Sends on Faders is active."}
      </p>
    </div>
  );
}
