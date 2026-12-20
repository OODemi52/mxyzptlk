import { InputGainKnob } from "@/components/ui/knob/knob";
import { LedButton } from "@/components/ui/button/led-button";
import { useEngineStore } from "@/features/engine/stores/engine-store";
import { useSelectionStore } from "@/features/selection/stores/selection-store";
import { useRoutingStore } from "@/features/routing/stores/routing-store";
import { useSendOnFader } from "@/features/routing/hooks/use-send-on-fader";
import { cn } from "@/lib/cn";
import {
  FADER_ACTION_BUTTON_CLASS,
  FADER_INACTIVE_ACTION_BUTTON_CLASS,
  FaderStrip,
} from "../../fader/components/fader-strip";
import { FaderActionButton } from "../../fader/components/fader-action-button";
import { FaderGainSlider } from "../../fader/components/fader-gain-slider";
import { StripScribbleLabel } from "../../fader/components/strip-scribble-label";

function MasterLimiterControl() {
  const thresholdDb = useEngineStore(
    (store) => store.state?.master_limiter_threshold_db ?? -0.2,
  );
  const setThresholdDb = useEngineStore(
    (store) => store.setMasterLimiterThresholdDb,
  );

  return (
    <InputGainKnob
      value={thresholdDb}
      min={-18}
      max={0}
      step={0.5}
      label="Limit"
      valueDisplay={(value) =>
        value >= -0.05 ? "Off" : `${value.toFixed(1)} dB`
      }
      valueAriaDisplay={(value) =>
        value >= -0.05
          ? "Limiter off"
          : `Limiter threshold ${value.toFixed(1)} decibels`
      }
      onChange={setThresholdDb}
    />
  );
}

function MasterSendsOnFaderButton() {
  const { active, canActivate } = useSendOnFader();
  const setSendsOnFaderActive = useRoutingStore(
    (store) => store.setSendsOnFaderActive,
  );

  return (
    <LedButton
      physical
      isToggle
      isLatched={active}
      isLit={active}
      led="red"
      size="sm"
      className={cn(
        "h-10 w-10 min-w-0 px-0 text-[0.4rem] font-semibold uppercase tracking-[0.08em] leading-[1.05]",
        active ? "animate-led-blink text-white" : "bg-white/5 text-ink",
      )}
      isDisabled={!canActivate}
      onPress={() => setSendsOnFaderActive(!active)}
    >
      <span className="whitespace-pre-line text-center">
        Sends{"\n"}On{"\n"}Fader
      </span>
    </LedButton>
  );
}

function MasterClearSoloButton() {
  const hasSolo = useEngineStore((store) => {
    const channels = store.state?.channels ?? [];
    const buses = store.state?.buses ?? [];
    return (
      channels.some((channel) => channel.solo) || buses.some((bus) => bus.solo)
    );
  });
  const clearSolos = useEngineStore((store) => store.clearSolos);

  return (
    <FaderActionButton
      label={
        <span className="text-center leading-tight">
          Clear
          <br />
          Solo
        </span>
      }
      isActive={hasSolo}
      className={FADER_ACTION_BUTTON_CLASS}
      inactiveClassName={FADER_INACTIVE_ACTION_BUTTON_CLASS}
      isDisabled={false}
      onPress={clearSolos}
      activeFillColor="#f0a930"
      activeGlowColor="rgba(240,169,48,0.5)"
    />
  );
}

function MasterLabel() {
  return (
    <div className="pointer-events-none">
      <StripScribbleLabel
        name="Main LR"
        color="Yellow"
        icon="Speaker"
      />
    </div>
  );
}

function MasterMuteButton() {
  const muted = useEngineStore((store) => store.state?.master_muted ?? false);
  const setMuted = useEngineStore((store) => store.setMasterMute);

  return (
    <FaderActionButton
      label="Mute"
      isActive={muted}
      className={FADER_ACTION_BUTTON_CLASS}
      inactiveClassName={FADER_INACTIVE_ACTION_BUTTON_CLASS}
      isDisabled={false}
      onPress={() => setMuted(!muted)}
      activeFillColor="#ef4444"
      activeGlowColor="rgba(239,68,68,0.55)"
    />
  );
}

function MasterFader() {
  const gainDb = useEngineStore((store) => store.state?.master_gain_db ?? 0);
  const setMasterGain = useEngineStore((store) => store.setMasterGain);

  return (
    <FaderGainSlider
      ariaLabel="Master fader"
      minValue={-60}
      maxValue={12}
      value={gainDb}
      isDisabled={false}
      onChange={setMasterGain}
    />
  );
}

export function MasterStrip() {
  const selectedTarget = useSelectionStore((store) => store.selectedTarget);
  const setSelectedTarget = useSelectionStore(
    (store) => store.setSelectedTarget,
  );
  const isSelected = selectedTarget.kind === "master";

  return (
    <div className="h-full">
      <FaderStrip
        isDisabled={false}
        isSelected={isSelected}
        onSelect={() => setSelectedTarget({ kind: "master" })}
        selectionTone={{
          fillColor: "#f0a930",
          glowColor: "rgba(240,169,48,0.55)",
        }}
        topControl={<MasterLimiterControl />}
        meter={
          <div className="flex h-full items-end justify-center">
            <MasterSendsOnFaderButton />
          </div>
        }
        soloControl={<MasterClearSoloButton />}
        label={<MasterLabel />}
        muteControl={<MasterMuteButton />}
        faderControl={<MasterFader />}
        footer={<p className="text-zinc-500 uppercase">Main</p>}
      />
    </div>
  );
}
