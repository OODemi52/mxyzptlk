import { FaderGainSlider } from "./fader-gain-slider";
import {
  formatSendLevel,
  SEND_MIN_DB,
  sendDbToLevel,
  sendLevelToDb,
} from "@/features/routing/send-level";

export function SendGainSlider({
  value,
  maxGain,
  isDisabled,
  ariaLabel,
  onChange,
  showScale = true,
}: {
  value: number;
  showScale?: boolean;
  maxGain: number;
  isDisabled: boolean;
  ariaLabel: string;
  onChange: (level: number) => void;
}) {
  const maxDb = sendLevelToDb(maxGain);

  return (
    <FaderGainSlider
      ariaLabel={ariaLabel}
      showScale={showScale}
      minValue={SEND_MIN_DB}
      maxValue={Math.max(SEND_MIN_DB + 0.5, maxDb)}
      value={Math.min(maxDb, sendLevelToDb(value))}
      step={0.5}
      isDisabled={isDisabled || maxDb <= SEND_MIN_DB}
      formatValue={() => formatSendLevel(value)}
      minLabel="−∞"
      onChange={(db) => onChange(sendDbToLevel(db, maxGain))}
    />
  );
}
