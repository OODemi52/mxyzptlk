import { StripPan } from "@/features/routing/components/strip-pan";
import type { SelectionTarget } from "@/features/selection/stores/selection-store";
import { requestMainRoute } from "@/features/actions/main-route";
import { LedButton } from "@/components/ui/button/led-button";
import { InputGainKnob } from "@/components/ui/knob/knob";
import { useEngineStore } from "@/features/engine/stores/engine-store";

import { useRoutingStore } from "@/features/routing/stores/routing-store";
import { useSelectionStore } from "@/features/selection/stores/selection-store";
import { stripTitle } from "@/features/actions/navigation";
import { useLinkingStore } from "@/features/linking/stores/linking-store";
import { getFixedPairLabel } from "@/features/linking/pairs";

export function MixControls() {
  const target = useSelectionStore((store) => store.selectedTarget);
  const routing = useRoutingStore((store) => store.snapshot);
  const detail = stripTitle(target);
  const pair = useLinkingStore(({ snapshot }) => {
    if (!snapshot || target.kind === "master") return null;
    const links = target.kind === "channel" ? snapshot.channels : snapshot.buses;
    return links[target.index] ? getFixedPairLabel(target.index, links.length) : null;
  });
  const strip = useEngineStore(
    (store) =>
      target.kind === "channel"
        ? store.state?.channels[target.index]
        : target.kind === "bus"
          ? store.state?.buses[target.index]
          : undefined,
    (a, b) =>
      a === b ||
      (!!a &&
        !!b &&
        a.muted === b.muted &&
        a.solo === b.solo &&
        a.polarity_inverted === b.polarity_inverted),
  );
  const trim = useEngineStore((store) =>
    target.kind === "channel" ? store.state?.channels[target.index]?.input_gain_db : undefined,
  );
  const ready = useEngineStore((store) => store.state !== null);
  const masterMuted = useEngineStore((store) => store.state?.master_muted ?? false);
  const limiter = useEngineStore((store) => store.state?.master_limiter_threshold_db ?? -1);

  const muted = strip?.muted ?? masterMuted;
  const toMaster =
    target.kind === "channel"
      ? (routing?.channel_routes[target.index]?.to_master ?? false)
      : target.kind === "bus"
        ? (routing?.buses[target.index]?.to_master ?? false)
        : true;
  const disabled = !ready || (target.kind !== "master" && !strip);

  return (
    <div className="control-deck">
      <div className="control-row">
        <div className="encoder-bank flex-1">
          {target.kind === "channel" && (
            <InputGainKnob
              control="trim"
              detail={detail}
              editable
              label="Trim"
              value={trim ?? 0}
              max={Math.max(trim ?? 0, 24)}
              isDisabled={disabled}
              onChange={(value) =>
                useEngineStore.getState().setChannelInputGain(target.index, value)
              }
            />
          )}
          <MixLevel
            target={target}
            detail={pair ? detail + " · Linked pair " + pair : detail}
            disabled={disabled}
          />
          {target.kind === "master" ? (
            <InputGainKnob
              control="ceiling"
              detail={detail}
              editable
              label="Ceiling"
              value={limiter}
              min={-18}
              max={0}
              step={0.1}
              isDisabled={disabled}
              onChange={(value) => useEngineStore.getState().setMasterLimiterThresholdDb(value)}
            />
          ) : (
            <StripPan target={target} />
          )}
        </div>
        <div className="mix-switches">
          <LedButton
            data-help="mute"
            isToggle
            isLit={muted}
            isDisabled={disabled}
            led="red"
            size="sm"
            className="h-7 px-3 text-[0.55rem] font-semibold uppercase tracking-[0.2em]"
            onPress={() => {
              const engine = useEngineStore.getState();
              if (target.kind === "channel") engine.setChannelMute(target.index, !muted);
              else if (target.kind === "bus") engine.setBusMute(target.index, !muted);
              else engine.setMasterMute(!muted);
            }}
          >
            Mute
          </LedButton>
          {target.kind !== "master" && (
            <>
              <LedButton
                data-help="solo"
                isToggle
                isLit={strip?.solo ?? false}
                isDisabled={disabled}
                led="amber"
                size="sm"
                className="h-7 px-3 text-[0.55rem] font-semibold uppercase tracking-[0.2em]"
                onPress={() => {
                  const engine = useEngineStore.getState();
                  if (target.kind === "channel") engine.setChannelSolo(target.index, !strip?.solo);
                  else engine.setBusSolo(target.index, !strip?.solo);
                }}
              >
                Solo
              </LedButton>
              <LedButton
                data-help="main"
                isToggle
                isLit={toMaster}
                isDisabled={disabled || !routing}
                led="green"
                size="sm"
                className="h-7 px-3 text-[0.55rem] font-semibold uppercase tracking-[0.2em]"
                onPress={() => requestMainRoute(target, !toMaster)}
              >
                Main LR
              </LedButton>
            </>
          )}
          {target.kind !== "master" && (
            <LedButton
              data-help="invert"
              isToggle
              isLit={strip?.polarity_inverted}
              isDisabled={disabled}
              led="blue"
              size="sm"
              onPress={() => {
                const api = useEngineStore.getState();
                if (target.kind === "channel")
                  api.setChannelPolarityInverted(target.index, !strip?.polarity_inverted);
                else api.setBusPolarityInverted(target.index, !strip?.polarity_inverted);
              }}
            >
              Ø Invert
            </LedButton>
          )}
        </div>
      </div>
      <p>
        {target.kind === "master"
          ? "Ceiling limits sample peaks. At 0 dBFS there is no headroom left."
          : "Solo affects the monitor only. Main LR routes this strip to the program mix."}
      </p>
    </div>
  );
}

// Metering and the other controls do not need to redraw with each fader step.
function MixLevel({
  target,
  detail,
  disabled,
}: {
  target: SelectionTarget;
  detail: string;
  disabled: boolean;
}) {
  const gain =
    useEngineStore(({ state }) =>
      target.kind === "channel"
        ? state?.channels[target.index]?.gain_db
        : target.kind === "bus"
          ? state?.buses[target.index]?.gain_db
          : state?.master_gain_db,
    ) ?? 0;
  return (
    <InputGainKnob
      control="fader"
      detail={detail}
      editable
      label="Level"
      value={gain}
      min={-60}
      max={12}
      isDisabled={disabled}
      onChange={(value) => {
        const engine = useEngineStore.getState();
        if (target.kind === "channel") engine.setChannelGain(target.index, value);
        else if (target.kind === "bus") engine.setBusGain(target.index, value);
        else engine.setMasterGain(value);
      }}
    />
  );
}
