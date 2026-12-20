import { NumericReadout } from "@/components/ui/knob/numeric-readout";
import { menuRef } from "@/components/ui/actions/menu";
import { sendMenu } from "@/features/actions/send-menu";
import { LedButton } from "@/components/ui/button/led-button";
import { SendGainSlider } from "@/features/fader-bank/fader/components/send-gain-slider";
import { MasterMeter } from "@/features/master/components/master-meter";
import { useEngineStore } from "@/features/engine/stores/engine-store";
import { useConsoleStore } from "@/features/console/stores/console-store";
import { BANK_SIZE, BankKeys } from "@/features/console/components/bank-keys";
import {
  getBusDisplayName,
  getChannelDisplayName,
  getSendIdentity,
} from "@/features/routing/strip-identity";
import { useRoutingStore } from "@/features/routing/stores/routing-store";
import { getSendTapPointLabel } from "@/features/routing/tap-points";
import {
  formatSendLevel,
  SEND_MIN_DB,
  sendLevelToDb,
  sendDbToLevel,
} from "@/features/routing/send-level";
import { useSelectionStore } from "@/features/selection/stores/selection-store";
import { useChannelSourceActive } from "@/features/routing/hooks/use-channel-source-active";
import "../sends.css";

function SendMeter({ index, isBus }: { index: number; isBus: boolean }) {
  const active = useChannelSourceActive(isBus ? null : index);
  const reading = useEngineStore((s) =>
    isBus ? s.signal?.levels.buses[index] : active ? s.signal?.levels.channels[index] : null,
  );
  const muted = useEngineStore((s) =>
    isBus ? s.state?.buses[index]?.muted : s.state?.channels[index]?.muted,
  );
  return (
    <div className="h-full w-2">
      <MasterMeter
        peak={reading?.peak}
        rms={reading?.rms}
        muted={muted}
        ledCount={30}
        gap={1}
        ledRadius={1}
        padding={0}
        style={{ padding: 0, border: 0, borderRadius: 0 }}
      />
    </div>
  );
}

export function SendsPage() {
  const target = useSelectionStore((s) => s.selectedTarget);
  const snapshot = useRoutingStore((s) => s.snapshot);
  const peer = useConsoleStore((s) => s.sendPeerIndex);
  const select = useConsoleStore((s) => s.setSendPeerIndex);
  if (!snapshot || target.kind === "master") return null;

  const toBus = target.kind === "channel";
  const peers = toBus ? snapshot.buses : snapshot.channel_routes;
  const selected = peer < peers.length ? peer : 0;
  const bank = Math.floor(selected / BANK_SIZE);
  const start = bank * BANK_SIZE;

  return (
    <div className="flex h-full min-h-0 flex-col gap-2">
      <div className="flex items-center justify-between">
        <span className="screen-caption">{toBus ? "Bus sends" : "Channel sends"}</span>
        <BankKeys count={peers.length} bank={bank} onChange={(i) => select(i * BANK_SIZE)} />
      </div>
      <div className="send-strips">
        {peers.slice(start, start + BANK_SIZE).map((_, offset) => {
          const index = start + offset;
          const channel = toBus ? target.index : index;
          const bus = toBus ? index : target.index;
          const route = snapshot.channel_routes[channel];
          const send = route?.sends[bus];
          const destination = snapshot.buses[bus];
          if (!send || !destination) return null;
          const name = toBus
            ? getBusDisplayName(destination, index)
            : getChannelDisplayName(route, index);
          const { slot, custom, title } = getSendIdentity(toBus ? "bus" : "channel", index, name);
          return (
            <div
              key={index}
              ref={menuRef(() => sendMenu(channel, bus))}
              className="send-strip"
              data-selected={selected === index}
            >
              <button
                type="button"
                className="send-destination"
                data-slot-label={custom ? slot : undefined}
                aria-label={title}
                aria-pressed={selected === index}
                title={title}
                onClick={() => select(index)}
              >
                <span className="truncate">{custom ? name : slot}</span>
              </button>
              <div className="flex min-h-0 justify-center gap-1 py-1">
                <SendMeter index={index} isBus={toBus} />
                <SendGainSlider
                  channel={channel}
                  bus={bus}
                  showScale={false}
                  ariaLabel={`${title} send level`}
                  value={send.level}
                  maxGain={destination.max_send_gain}
                  isDisabled={!send.enabled}
                  onChange={(value) => {
                    if (selected !== index) select(index);
                    useRoutingStore.getState().setSendLevel(channel, bus, value);
                  }}
                />
              </div>
              <NumericReadout
                key={channel + ":" + bus}
                control="send"
                label={`Channel ${channel + 1} to bus ${bus + 1}`}
                text={formatSendLevel(send.level).replace(" dB", "")}
                disabled={destination.max_send_gain <= 0}
                menu={() => sendMenu(channel, bus)}
                entry={{
                  value: sendLevelToDb(send.level),
                  min: SEND_MIN_DB,
                  max: sendLevelToDb(destination.max_send_gain),
                  commit: (db) =>
                    useRoutingStore
                      .getState()
                      .setSendLevel(channel, bus, sendDbToLevel(db, destination.max_send_gain)),
                }}
              />
              <LedButton
                isToggle
                size="sm"
                led="red"
                className="w-full px-0"
                aria-label={`Mute send ${title}`}
                isLit={!send.enabled}
                onPress={() =>
                  useRoutingStore.getState().setSendEnabled(channel, bus, !send.enabled)
                }
              >
                Mute
              </LedButton>
              <button
                type="button"
                aria-label={`Select ${title} · ${getSendTapPointLabel(send.tap_point)}`}
                onClick={() => select(index)}
              >
                {getSendTapPointLabel(send.tap_point)}
              </button>
            </div>
          );
        })}
      </div>
      <div className="text-center text-[0.68rem] text-ink-muted">
        Send levels in dB · Meters show {toBus ? "bus outputs" : "pre-fader channels"} in dBFS
      </div>
    </div>
  );
}
