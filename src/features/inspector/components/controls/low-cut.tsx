import { PowerIcon } from "@phosphor-icons/react/dist/ssr";

import { InputGainKnob } from "@/components/ui/knob/knob";
import { LedButton } from "@/components/ui/button/led-button";
import { useEngineStore } from "@/features/engine/stores/engine-store";

const LOW_CUT_BAND_INDEX = 0;
const LOW_CUT_MIN = 20;
const LOW_CUT_MAX = 400;

export function LowCut({ index }: { index: number }) {
  const band = useEngineStore(
    (store) => store.state?.channels[index]?.eq_bands[LOW_CUT_BAND_INDEX],
  );
  const isEnabled = band?.enabled ?? false;
  const freqHz = band?.frequency_hz ?? 100;
  const setBandEnabled = useEngineStore((store) => store.setChannelEqBandEnabled);
  const setBandType = useEngineStore((store) => store.setChannelEqBandType);
  const setBandFreqHz = useEngineStore((store) => store.setChannelEqBandFrequencyHz);

  return (
    <div className="filter-control">
      <InputGainKnob
        control="lowCut"
        editable
        value={freqHz}
        min={LOW_CUT_MIN}
        max={LOW_CUT_MAX}
        step={1}
        label="Low Cut"
        isDisabled={!isEnabled}
        onChange={(value) => setBandFreqHz(index, LOW_CUT_BAND_INDEX, value)}
        valueDisplay={(value) => `${Math.round(value)} Hz`}
        valueAriaDisplay={(value) => `${Math.round(value)} Hz`}
      />
      <LedButton
        data-help="lowCut"
        isToggle
        isLit={isEnabled}
        led="blue"
        size="sm"
        isIconOnly
        aria-label="Low cut toggle"
        className="h-7 w-7 px-0"
        onPress={() => {
          const next = !isEnabled;
          if (next) {
            setBandType(index, LOW_CUT_BAND_INDEX, "HighPass");
          }
          setBandEnabled(index, LOW_CUT_BAND_INDEX, next);
        }}
      >
        <PowerIcon size={14} weight="bold" />
      </LedButton>
    </div>
  );
}
