import { useAudioIoState } from "@/features/audio-devices/hooks/use-audio-io-state";
import { LedButton } from "@/components/ui/button/led-button";
import { InputGainKnob } from "@/components/ui/knob/knob";
import { useEngineStore } from "@/features/engine/stores/engine-store";

export function MonitorControls() {
  const { data: audio } = useAudioIoState();
  const gain = useEngineStore((store) => store.state?.monitor_gain_db ?? 0);
  const muted = useEngineStore((store) => store.state?.monitor_muted ?? false);
  const mode = useEngineStore((store) => store.state?.solo_mode ?? "pfl");
  const ready = useEngineStore((store) => store.state !== null);
  const soloCount = useEngineStore((store) => {
    const state = store.state;
    if (!state) return 0;
    let count = 0;
    for (const channel of state.channels) if (channel.solo) count += 1;
    for (const bus of state.buses) if (bus.solo) count += 1;
    return count;
  });

  return (
    <div className="control-deck">
      <div className="control-row">
        <div className="encoder-bank flex-1">
          <InputGainKnob
            control="monitor"
            label="Monitor"
            value={gain}
            min={-60}
            max={12}
            isDisabled={!ready}
            onChange={(value) => useEngineStore.getState().setMonitorGain(value)}
          />
        </div>
        <div className="mix-switches monitor-switches">
          <LedButton
            data-help="monitorMute"
            isToggle
            isLit={muted}
            led="red"
            size="sm"
            isDisabled={!ready}
            className="h-7 px-3 text-[0.55rem] font-semibold uppercase tracking-[0.2em]"
            onPress={() => useEngineStore.getState().setMonitorMute(!muted)}
          >
            Monitor mute
          </LedButton>
          <LedButton
            data-help="clearSolo"
            isDisabled={soloCount === 0}
            led="amber"
            size="sm"
            className="h-7 px-3 text-[0.55rem] font-semibold uppercase tracking-[0.2em]"
            onPress={() => useEngineStore.getState().clearSolos()}
          >
            Clear solo{soloCount ? ` (${soloCount})` : ""}
          </LedButton>
          {(["pfl", "afl"] as const).map((choice) => (
            <LedButton
              data-help={choice}
              key={choice}
              isToggle
              isLit={mode === choice}
              led="amber"
              size="sm"
              isDisabled={!ready}
              className="h-7 px-3 text-[0.55rem] font-semibold uppercase tracking-[0.2em]"
              onPress={() => useEngineStore.getState().setSoloMode(choice)}
            >
              {choice.toUpperCase()}
            </LedButton>
          ))}
        </div>
      </div>
      <p className="text-[0.65rem] text-ink-muted">
        {audio?.selected_monitor_device_id === null
          ? "No monitor output. Solo and monitor controls won’t change Program Output."
          : soloCount === 0
            ? "Headphones follow the program mix."
            : mode === "pfl"
              ? "PFL plays soloed sources before faders and mutes."
              : "AFL plays soloed sources after faders, mutes, and pan."}
      </p>
    </div>
  );
}
