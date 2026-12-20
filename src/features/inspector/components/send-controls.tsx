import { useConsoleStore } from "@/features/console/stores/console-store";

import { AppSelect } from "@/components/ui/app-select";
import { LedButton } from "@/components/ui/button/led-button";
import { InputGainKnob } from "@/components/ui/knob/knob";
import { useSendOnFader } from "@/features/routing/hooks/use-send-on-fader";
import { useFaderBankStore } from "@/features/fader-bank/stores/fader-bank-store";
import {
  formatSendLevel,
  SEND_MIN_DB,
  sendDbToLevel,
  sendLevelToDb,
} from "@/features/routing/send-level";
import { getBusDisplayName, getChannelDisplayName } from "@/features/routing/strip-identity";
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
          label: getBusDisplayName(bus, index),
          textValue: getBusDisplayName(bus, index),
        }))
      : (routing?.channel_routes ?? []).map((route, index) => ({
          id: String(index),
          label: getChannelDisplayName(route, index),
          textValue: getChannelDisplayName(route, index),
        }));
  const safePeerIndex = peerIndex < options.length ? peerIndex : 0;
  const channelIndex = target.kind === "channel" ? target.index : safePeerIndex;
  const busIndex = target.kind === "bus" ? target.index : safePeerIndex;
  const send = routing?.channel_routes[channelIndex]?.sends[busIndex];
  const bus = routing?.buses[busIndex];

  if (target.kind === "master" || !send || !bus) {
    return (
      <p className="text-[0.75rem] text-ink-muted">
        Select a channel or bus to adjust its sends.
      </p>
    );
  }

  const maxDb = sendLevelToDb(bus.max_send_gain);

  return (
    <div className="control-deck">
      <div className="control-row">
        <div className="grid w-1/3 min-w-0 gap-2">
          <div className="text-[0.7rem] font-semibold uppercase tracking-[0.2em] text-ink-muted">
            {target.kind === "channel" ? "Send destination" : "Send source"}
          </div>
          <AppSelect
            ariaLabel={
              target.kind === "channel" ? "Send destination bus" : "Send source channel"
            }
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
          <div className="col-span-2">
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
                  useRoutingStore
                    .getState()
                    .setSendTapPoint(channelIndex, busIndex, value as SendTapPoint);
                }
              }}
            />
          </div>
          <LedButton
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
            isToggle
            isLit={active}
            led="amber"
            size="sm"
            isDisabled={!canActivate}
            className="h-7 px-3 text-[0.55rem] font-semibold uppercase tracking-[0.2em]"
            onPress={() => {
              if (!active)
                useFaderBankStore
                  .getState()
                  .setBankLayer(target.kind === "channel" ? "bus" : "channel");
              useRoutingStore.getState().setSendsOnFaderActive(!active);
            }}
          >
            Sends on faders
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
