import { PowerIcon } from "@phosphor-icons/react/dist/ssr";

import { InputGainKnob } from "@/components/ui/knob/knob";
import { LedButton } from "@/components/ui/button/led-button";
import { useEngineStore } from "@/features/engine/stores/engine-store";

const HIGH_CUT_MIN = 1000;
const HIGH_CUT_MAX = 22_000;

export function HighCut({ index }: { index: number }) {
  const bandIndex = useEngineStore((store) =>
    Math.max((store.state?.channels[index]?.eq_bands.length ?? 1) - 1, 0),
  );
  const band = useEngineStore((store) => store.state?.channels[index]?.eq_bands[bandIndex]);
  const isEnabled = band?.enabled ?? false;
  const freqHz = band?.frequency_hz ?? 18_000;
  const setBandEnabled = useEngineStore((store) => store.setChannelEqBandEnabled);
  const setBandType = useEngineStore((store) => store.setChannelEqBandType);
  const setBandFreqHz = useEngineStore((store) => store.setChannelEqBandFrequencyHz);

  return (
    <div className="filter-control">
      <InputGainKnob
        control="highCut"
        editable
        value={freqHz}
        min={HIGH_CUT_MIN}
        max={HIGH_CUT_MAX}
        step={10}
        label="High Cut"
        isDisabled={!isEnabled}
        onChange={(value) => setBandFreqHz(index, bandIndex, value)}
        valueDisplay={(value) => `${Math.round(value)} Hz`}
        valueAriaDisplay={(value) => `${Math.round(value)} Hz`}
      />
      <LedButton
        data-help="highCut"
        isToggle
        isLit={isEnabled}
        led="blue"
        size="sm"
        isIconOnly
        aria-label="High cut toggle"
        className="h-7 w-7 px-0"
        onPress={() => {
          const next = !isEnabled;
          setBandType(index, bandIndex, "LowPass");
          setBandEnabled(index, bandIndex, next);
        }}
      >
        <PowerIcon size={14} weight="bold" />
      </LedButton>
    </div>
  );
}
