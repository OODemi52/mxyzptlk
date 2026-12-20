import { sendMenu } from "@/features/actions/send-menu";
import { FaderGainSlider } from "./fader-gain-slider";
import {
  formatSendLevel,
  SEND_MIN_DB,
  sendDbToLevel,
  sendLevelToDb,
} from "@/features/routing/send-level";

export function SendGainSlider({
  channel,
  bus,
  value,
  maxGain,
  isDisabled,
  ariaLabel,
  onChange,
  showScale = true,
}: {
  channel: number;
  bus: number;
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
      control="send"
      menu={() => sendMenu(channel, bus)}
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
