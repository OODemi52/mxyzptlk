import { InputGainKnob } from "@/components/ui/knob/knob";
import { useEngineStore } from "@/features/engine/stores/engine-store";

function formatPan(value: number) {
  return Math.abs(value) < 0.01
    ? "C"
    : `${Math.round(Math.abs(value) * 100)}${value < 0 ? "L" : "R"}`;
}

export function Pan({ index }: { index: number }) {
  const pan = useEngineStore((store) => store.state?.channels[index]?.pan ?? 0);
  const setChannelPan = useEngineStore((store) => store.setChannelPan);

  return (
    <InputGainKnob
      value={pan}
      min={-1}
      max={1}
      step={0.01}
      label="Pan"
      tone="green"
      valueDisplay={formatPan}
      valueAriaDisplay={(value) =>
        Math.abs(value) < 0.01
          ? "Center"
          : `${Math.round(Math.abs(value) * 100)} percent ${value < 0 ? "left" : "right"}`
      }
      onChange={(next) => setChannelPan(index, next)}
    />
  );
}
