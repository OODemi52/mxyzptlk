import { memo } from "react";
import { Slider } from "@heroui/react";

import { getFaderScale, normalizeSliderValue } from "../../utils/slider";

type FaderGainSliderProps = {
  value: number;
  isDisabled: boolean;
  onChange: (nextValue: number) => void;
  minValue?: number;
  maxValue?: number;
  step?: number;
  ariaLabel: string;
  showScale?: boolean;
  formatValue?: (value: number) => string;
  minLabel?: string;
};

function formatDbMark(value: number) {
  return value > 0 ? `+${value}` : String(value);
}

const FaderScale = memo(function FaderScale({
  minValue,
  maxValue,
  minLabel,
}: {
  minValue: number;
  maxValue: number;
  minLabel?: string;
}) {
  const scale = getFaderScale(minValue, maxValue);
  return (
    <>
      {scale.map(({ db, major, percent }) => (
        <span
          key={db}
          aria-hidden="true"
          className={major ? "fader-tick major" : "fader-tick minor"}
          data-db={db}
          style={{ bottom: `${percent}%` }}
        >
          {major && <span>{db === minValue && minLabel ? minLabel : formatDbMark(db)}</span>}
        </span>
      ))}
    </>
  );
});

export function FaderGainSlider({
  value,
  isDisabled,
  onChange,
  minValue = -60,
  maxValue = 12,
  step = 0.5,
  ariaLabel,
  showScale = true,
  formatValue,
  minLabel,
}: FaderGainSliderProps) {
  const clampedValue = Math.min(maxValue, Math.max(minValue, value));
  const displayedValue = formatValue ? formatValue(clampedValue) : `${clampedValue.toFixed(1)} dB`;

  return (
    <Slider
      className="mixer-fader h-full min-h-0 w-12"
      orientation="vertical"
      minValue={minValue}
      maxValue={maxValue}
      step={step}
      value={value}
      isDisabled={isDisabled}
      onChange={(nextValue) => onChange(normalizeSliderValue(nextValue))}
      aria-label={ariaLabel}
      aria-valuetext={displayedValue}
    >
      <Slider.Track className="mixer-fader-track relative h-full">
        <Slider.Fill className="mixer-fader-fill absolute bg-transparent" />
        {showScale && <FaderScale minValue={minValue} maxValue={maxValue} minLabel={minLabel} />}
        <Slider.Thumb className="mixer-fader-thumb" />
      </Slider.Track>
      <span
        aria-hidden="true"
        className="mixer-fader-tooltip pointer-events-none absolute left-1/2 z-30 -translate-x-1/2 whitespace-nowrap rounded-md border border-zinc-700 bg-zinc-950/95 px-2 py-1 text-[0.65rem] font-semibold tabular-nums text-zinc-100 shadow-lg"
      >
        {displayedValue}
      </span>
    </Slider>
  );
}
