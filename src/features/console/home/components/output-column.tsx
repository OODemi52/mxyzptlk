import { FaderGainSlider } from "@/features/fader-bank/fader/components/fader-gain-slider";
import { CompactLedMeter } from "@/features/meter/components/compact-led-meter";
import {
  IN_LED_BORDER_COLOR,
  IN_LED_COUNT,
  IN_LED_WIDTH,
  IN_MAX_DB,
  IN_MIN_DB,
  IN_ROW_SIZE,
} from "@/features/console/home/constants";
import { useOutputMeterState } from "@/features/console/home/hooks/use-output-meter-state";
import { useEngineStore } from "@/features/engine/stores/engine-store";
import type { ProcessingTarget } from "../processing-target";

export function OutputColumn({
  target,
  label,
}: {
  target: ProcessingTarget;
  label: string;
}) {
  const setChannelGain = useEngineStore((store) => store.setChannelGain);
  const setBusGain = useEngineStore((store) => store.setBusGain);
  const meter = useOutputMeterState(target);
  const isInactive = !target || !meter.active;

  return (
    <div className="flex flex-col gap-2 p-2">
      <div className="bg-zinc-700 text-center text-[0.65rem] font-semibold uppercase tracking-[0.2em] text-ink">
        Out
      </div>
      <div className="flex flex-1 gap-2">
        <div className="flex h-full w-12 items-stretch justify-center bg-zinc-900/85">
          <FaderGainSlider
            ariaLabel={`${label} output fader`}
            minValue={-60}
            maxValue={12}
            step={0.1}
            value={meter.gainDb}
            isDisabled={!target}
            onChange={(nextValue) => {
              if (target?.kind === "channel") setChannelGain(target.index, nextValue);
              else if (target?.kind === "bus") setBusGain(target.index, nextValue);
            }}
          />
        </div>
        <CompactLedMeter
          peak={meter.peak}
          rms={meter.rms}
          muted={meter.muted}
          ledCount={IN_LED_COUNT}
          rowSize={IN_ROW_SIZE}
          ledWidth={IN_LED_WIDTH}
          ledBorderColor={IN_LED_BORDER_COLOR}
          minDb={IN_MIN_DB}
          maxDb={IN_MAX_DB}
          showTooltip={!isInactive}
        />
      </div>
      <div className="text-center text-[0.55rem] font-semibold uppercase tracking-[0.2em] text-ink-muted">
        {label}
      </div>
    </div>
  );
}
