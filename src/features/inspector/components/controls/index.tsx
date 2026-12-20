import { HighCut } from "./high-cut";
import { LowCut } from "./low-cut";
import { Pan } from "./pan";
import { Polarity } from "./polarity";

export function InspectorControls({ channelIndex }: { channelIndex: number }) {
  return (
    <div className="flex flex-col items-center gap-3 rounded-xl border border-zinc-800/80 bg-white/3 px-3 py-2">
      <Pan index={channelIndex} />
      <LowCut index={channelIndex} />
      <HighCut index={channelIndex} />
      <Polarity index={channelIndex} />
    </div>
  );
}
