import { AppSelect } from "@/components/ui/app-select";
import { InputGainKnob } from "@/components/ui/knob/knob";
import { useEngineStore } from "@/features/engine/stores/engine-store";

import { getDefaultChannelSource, getSourceOptionCount } from "@/features/routing/source-patching";
import { useRoutingStore } from "@/features/routing/stores/routing-store";
import { HighCut } from "./controls/high-cut";
import { LowCut } from "./controls/low-cut";
import { Polarity } from "./controls/polarity";

export function InputControls({ index }: { index: number }) {
  const channel = useEngineStore((store) => store.state?.channels[index]);
  const channels = useEngineStore((store) => store.state?.configuration.channel_count ?? 32);
  const inputChannels = useEngineStore((store) => store.signal?.input.channels ?? 0);
  const routing = useRoutingStore((store) => store.snapshot);
  const source = routing?.channel_sources[index] ?? getDefaultChannelSource(index);
  const count = getSourceOptionCount(inputChannels, routing?.channel_sources ?? [], channels);

  return (
    <div className="control-deck">
      <div className="control-row">
        <div className="grid w-1/4 min-w-0 gap-2">
          <span className="screen-caption">Source</span>
          <AppSelect
            ariaLabel="Selected channel input source"
            value={source.kind === "off" ? "off" : String(source.channel_index)}
            options={[
              { id: "off", label: "Off", textValue: "Off" },
              ...Array.from({ length: count }, (_, channel) => ({
                id: String(channel),
                label: `Input ${channel + 1}`,
                textValue: `Input ${channel + 1}`,
              })),
            ]}
            placeholder="Input source"
            compact
            isDisabled={!channel || !routing}
            onChange={(value) => {
              if (value === null) return;
              useRoutingStore
                .getState()
                .setChannelSource(
                  index,
                  value === "off"
                    ? { kind: "off" }
                    : { kind: "input_channel", channel_index: Number(value) },
                );
            }}
          />
          <Polarity index={index} />
        </div>
        <div className="encoder-bank flex-1">
          <InputGainKnob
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
