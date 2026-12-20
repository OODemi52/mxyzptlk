import { LedButton } from "@/components/ui/button/led-button";
import { InputGainKnob } from "@/components/ui/knob/knob";
import { useEngineStore } from "@/features/engine/stores/engine-store";

import { useRoutingStore } from "@/features/routing/stores/routing-store";
import { useSelectionStore } from "@/features/selection/stores/selection-store";

export function MixControls() {
  const target = useSelectionStore((store) => store.selectedTarget);
  const routing = useRoutingStore((store) => store.snapshot);
  const strip = useEngineStore((store) =>
    target.kind === "channel"
      ? store.state?.channels[target.index]
      : target.kind === "bus"
        ? store.state?.buses[target.index]
        : undefined,
  );
  const trim = useEngineStore((store) =>
    target.kind === "channel" ? store.state?.channels[target.index]?.input_gain_db : undefined,
  );
  const ready = useEngineStore((store) => store.state !== null);
  const masterGain = useEngineStore((store) => store.state?.master_gain_db ?? 0);
  const masterMuted = useEngineStore((store) => store.state?.master_muted ?? false);
  const limiter = useEngineStore((store) => store.state?.master_limiter_threshold_db ?? -1);

  const gain = strip?.gain_db ?? masterGain;
  const muted = strip?.muted ?? masterMuted;
  const toMaster =
    target.kind === "channel"
      ? (routing?.channel_routes[target.index]?.to_master ?? false)
      : target.kind === "bus"
        ? (routing?.buses[target.index]?.to_master ?? false)
        : true;
  const disabled = !ready || (target.kind !== "master" && !strip);

  const setPan = (value: number) => {
    const engine = useEngineStore.getState();
    if (target.kind === "channel") engine.setChannelPan(target.index, value);
    else if (target.kind === "bus") engine.setBusPan(target.index, value);
  };
  return (
    <div className="control-deck">
      <div className="control-row">
        <div className="encoder-bank flex-1">
          {target.kind === "channel" && (
            <InputGainKnob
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
          <InputGainKnob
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
          {target.kind === "master" ? (
            <InputGainKnob
              editable
              label="Ceiling"
              valueDisplay={(value) => (value >= -0.05 ? "Off" : `${value.toFixed(1)} dB`)}
              value={limiter}
              min={-18}
              max={0}
              step={0.1}
              isDisabled={disabled}
              onChange={(value) => useEngineStore.getState().setMasterLimiterThresholdDb(value)}
            />
          ) : (
            <InputGainKnob
              label="Pan"
              value={strip?.pan ?? 0}
              min={-1}
              max={1}
              step={0.01}
              tone="green"
              isDisabled={disabled}
              valueDisplay={(value) =>
                Math.abs(value) < 0.01
                  ? "C"
                  : `${Math.round(Math.abs(value) * 100)}${value < 0 ? "L" : "R"}`
              }
              editable={{
                value: Math.round((strip?.pan ?? 0) * 100),
                min: -100,
                max: 100,
                commit: (n) => setPan(Math.round(n) / 100),
              }}
              onChange={setPan}
            />
          )}
        </div>
        <div className="mix-switches">
          <LedButton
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
                isToggle
                isLit={toMaster}
                isDisabled={disabled || !routing}
                led="green"
                size="sm"
                className="h-7 px-3 text-[0.55rem] font-semibold uppercase tracking-[0.2em]"
                onPress={() => {
                  const routes = useRoutingStore.getState();
                  if (target.kind === "channel") routes.setRouteToMaster(target.index, !toMaster);
                  else routes.setBusToMaster(target.index, !toMaster);
                }}
              >
                Main LR
              </LedButton>
            </>
          )}
          {target.kind !== "master" && (
            <LedButton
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
          ? "Ceiling sets the sample-peak limiter. At 0 dB the limiter is off."
          : "Solo affects the monitor only. Main LR routes this strip to the program mix."}
      </p>
    </div>
  );
}
