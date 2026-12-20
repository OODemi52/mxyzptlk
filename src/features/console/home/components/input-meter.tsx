import { CompactLedMeter } from "@/features/meter/components/compact-led-meter";
import {
  IN_LED_BORDER_COLOR,
  IN_LED_COUNT,
  IN_LED_WIDTH,
  IN_MAX_DB,
  IN_MIN_DB,
  IN_ROW_SIZE,
} from "@/features/console/home/constants";
import { useInputMeterState } from "@/features/console/home/hooks/use-input-meter-state";

export function InputMeter({
  channelIndex,
  className,
}: {
  channelIndex: number | null;
  className?: string;
}) {
  const meter = useInputMeterState(channelIndex);
  const isInactive = channelIndex === null || !meter.active;

  return (
    <div className={className}>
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
  );
}
