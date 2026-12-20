import { menuRef } from "@/components/ui/actions/menu";
import { stripMenu } from "@/features/actions/strip-menu";
import { sourceIndex } from "@/features/routing/input-patch";
import { requestSendTap, sendMenu } from "@/features/actions/send-menu";
import { showDialog } from "@/components/ui/actions/menu";
import { LinkPreview } from "@/features/linking/link-preview";
import { ProcessorSwitch } from "@/components/ui/processor-switch";
import { AppSelect } from "@/components/ui/app-select";
import { LedButton } from "@/components/ui/button/led-button";
import { useEngineStore } from "@/features/engine/stores/engine-store";
import { useSelectionStore } from "@/features/selection/stores/selection-store";
import { useRoutingStore } from "@/features/routing/stores/routing-store";
import { useConsoleStore } from "@/features/console/stores/console-store";
import { useLinkingStore } from "@/features/linking/stores/linking-store";
import { getFixedPairLabel } from "@/features/linking/pairs";
import { getChannelSourceLabel, getDefaultChannelSource } from "@/features/routing/source-patching";
import { getBusDisplayName } from "@/features/routing/strip-identity";
import { formatSendLevel } from "@/features/routing/send-level";
import { SEND_TAP_POINTS, getSendTapPointFullLabel } from "@/features/routing/tap-points";
import { useInputMeterState } from "../hooks/use-input-meter-state";
import { LevelBar } from "./level-bar";
import { EqHomeOverview } from "./eq-home-overview";

function ConfigMeters({ index, input }: { index: number; input: number | null }) {
  const raw = useEngineStore((s) => {
    const signal = s.signal;
    if (
      !signal?.input.connected ||
      signal.details?.kind !== "io" ||
      input === null ||
      input >= signal.input.channels
    )
      return 0;
    return signal.details.inputs[input] ?? 0;
  });
  const meter = useInputMeterState(index);
  return (
    <div className="config-levels" data-help="inputMeter">
      <LevelBar label="Pre trim" reading={{ peak: raw, rms: 0 }} peakOnly />
      <LevelBar label="Pre fader" reading={meter} />
    </div>
  );
}

export function ConfigPage() {
  const target = useSelectionStore((s) => s.selectedTarget);
  const index = target.kind === "channel" ? target.index : -1;
  const channel = useEngineStore((s) => s.state?.channels[index]);
  const sources = useEngineStore((s) => (s.signal?.input.connected ? s.signal.input.channels : 0));
  const snapshot = useRoutingStore((s) => s.snapshot);
  const links = useLinkingStore((s) => s.snapshot?.channels);
  const peer = useConsoleStore((s) => s.sendPeerIndex);
  const setPeer = useConsoleStore((s) => s.setSendPeerIndex);

  if (target.kind !== "channel" || !channel || !snapshot) return null;
  const source = snapshot.channel_sources[index] ?? getDefaultChannelSource(index);
  const unavailable = source.kind === "input_channel" && source.channel_index >= sources;
  const pair = getFixedPairLabel(index, links?.length ?? 0);
  const linked = links?.[index] ?? false;
  const buses = snapshot.buses;
  const bus = peer < buses.length ? peer : 0;
  const send = snapshot.channel_routes[index]?.sends[bus];

  return (
    <div className="config-page">
      <div className="screen-block config-source" ref={menuRef(() => stripMenu(target))}>
        <div className="screen-caption">
          <span className={unavailable ? "text-amber-300" : ""}>
            {getChannelSourceLabel(source)} {unavailable && "· Unavailable"}
          </span>
          <span className="normal-case">Trim {channel.input_gain_db.toFixed(1)} dB</span>
        </div>
        <ConfigMeters
          index={index}
          input={sourceIndex(source)}
          key={index + "-" + sourceIndex(source)}
        />
        <div className="grid grid-cols-2 gap-2">
          <ProcessorSwitch
            showLabel
            label={"Link " + (pair ?? "pair")}
            enabled={linked}
            disabled={!pair}
            onChange={() => showDialog(<LinkPreview target={target} />)}
          />
          <ProcessorSwitch
            showLabel
            label="Invert polarity"
            enabled={channel.polarity_inverted}
            onChange={(next) => useEngineStore.getState().setChannelPolarityInverted(index, next)}
          />
        </div>
      </div>
      <EqHomeOverview target={target} />
      <div className="screen-block grid gap-2" ref={menuRef(() => sendMenu(index, bus))}>
        <div className="flex items-center justify-between gap-2">
          <div className="screen-caption">Send tap</div>
          <AppSelect
            ariaLabel="Destination bus"
            compact
            placeholder="Select bus"
            options={buses.map((item, i) => ({
              id: String(i),
              label: getBusDisplayName(item, i),
              textValue: getBusDisplayName(item, i),
            }))}
            value={buses.length ? String(bus) : null}
            isDisabled={!buses.length}
            onChange={(next) => {
              if (next !== null) setPeer(Number(next));
            }}
          />
          <span className="text-xs text-ink-muted">
            {send?.enabled ? formatSendLevel(send.level) : "Muted"}
          </span>
        </div>
        <div className="grid grid-cols-4 gap-1">
          {SEND_TAP_POINTS.map((tap) => (
            <LedButton
              key={tap}
              className="w-full px-0"
              isToggle
              isLit={send?.tap_point === tap}
              size="sm"
              led="amber"
              isDisabled={!send}
              onPress={() => requestSendTap(index, bus, tap)}
            >
              {getSendTapPointFullLabel(tap)}
            </LedButton>
          ))}
        </div>
      </div>
    </div>
  );
}
