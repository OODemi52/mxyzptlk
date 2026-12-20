import { InputGainKnob } from "@/components/ui/knob/knob";
import { useEngineStore } from "@/features/engine/stores/engine-store";
import type { StripTarget } from "../types";
import { useRoutingStore } from "../stores/routing-store";
import { getResolvedSelectionIdentity } from "../strip-identity";

export function StripPan({ target }: { target: StripTarget }) {
  const { index, kind } = target;
  const pan = useEngineStore(({ state }) =>
    kind === "channel" ? state?.channels[index]?.pan : state?.buses[index]?.pan,
  );
  const detail = useRoutingStore(({ snapshot }) => {
    const identity = getResolvedSelectionIdentity(snapshot, target);
    return identity.secondaryLabel + " · " + identity.name;
  });
  const setPan = (value: number) => {
    const engine = useEngineStore.getState();
    if (kind === "channel") engine.setChannelPan(index, value);
    else engine.setBusPan(index, value);
  };
  return (
    <InputGainKnob
      control="pan"
      detail={detail}
      value={pan ?? 0}
      min={-1}
      max={1}
      step={0.01}
      label="Pan"
      tone="green"
      isDisabled={pan === undefined}
      valueDisplay={(v) =>
        Math.abs(v) < 0.01 ? "C" : Math.round(Math.abs(v) * 100) + (v < 0 ? "L" : "R")
      }
      valueAriaDisplay={(v) =>
        Math.abs(v) < 0.01
          ? "Center"
          : Math.round(Math.abs(v) * 100) + " percent " + (v < 0 ? "left" : "right")
      }
      editable={{
        value: Math.round((pan ?? 0) * 100),
        min: -100,
        max: 100,
        commit: (n) => setPan(Math.round(n) / 100),
      }}
      onChange={setPan}
    />
  );
}
