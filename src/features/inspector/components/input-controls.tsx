import { openInputPatch } from "@/features/console/overview-navigation";
import { InputGainKnob } from "@/components/ui/knob/knob";
import { useEngineStore } from "@/features/engine/stores/engine-store";

import { getDefaultChannelSource, getChannelSourceLabel } from "@/features/routing/source-patching";
import { useRoutingStore } from "@/features/routing/stores/routing-store";
import { HighCut } from "./controls/high-cut";
import { LowCut } from "./controls/low-cut";
import { Polarity } from "./controls/polarity";

export function InputControls({ index }: { index: number }) {
  const channel = useEngineStore((store) => store.state?.channels[index]);
  const routing = useRoutingStore((store) => store.snapshot);
  const source = routing?.channel_sources[index] ?? getDefaultChannelSource(index);

  return (
    <div className="control-deck">
      <div className="control-row">
        <div className="grid w-1/4 min-w-0 gap-2">
          <span className="screen-caption">Source</span>
          <button
            type="button"
            className="source-inspect"
            data-help="source"
            aria-label={"Inspect source for channel " + (index + 1)}
            disabled={!channel || !routing}
            onClick={() => openInputPatch(index)}
          >
            {getChannelSourceLabel(source)}
            <span aria-hidden="true">›</span>
          </button>
          <Polarity index={index} />
        </div>
        <div className="encoder-bank flex-1">
          <InputGainKnob
            control="trim"
            label="Trim"
            editable
            max={60}
            value={channel?.input_gain_db ?? 0}
            isDisabled={!channel}
            onChange={(value) => useEngineStore.getState().setChannelInputGain(index, value)}
          />
          {channel && (
            <>
              <LowCut index={index} />
              <HighCut index={index} />
            </>
          )}
        </div>
      </div>
      <p>Trim adjusts the signal after it leaves the X32 preamp.</p>
    </div>
  );
}
