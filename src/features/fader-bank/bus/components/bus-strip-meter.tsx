import { FaderMeter } from "../../fader/components/fader-meter";

export function BusStripMeter({ index }: { index: number }) {
  return <FaderMeter group="buses" index={index} active />;
}
