import { useState } from "react";

import { useEngineStore } from "../../../engine/stores/engine-store";
import { FaderMeter } from "../../fader/components/fader-meter";
import {
  areActiveMeterStatesEqual,
  areActiveMeterStatesQuantizedEqual,
} from "../../utils/meter";
import { useChannelSourceActive } from "@/features/routing/hooks/use-channel-source-active";

export function ChannelStripMeter({ index }: { index: number }) {
  const [isHovered, setIsHovered] = useState(false);
  const muted = useEngineStore((store) => store.state?.channels[index]?.muted ?? false);
  const active = useChannelSourceActive(index);
  const gateReducing = useEngineStore((s) => (s.signal?.expander.channels[index] ?? 0) < 0);
  const compressorReducing = useEngineStore(
    (s) => (s.signal?.compressor.channels[index] ?? 0) < 0,
  );
  const meter = useEngineStore(
    (store) => {
      const reading = active ? store.signal?.levels.channels[index] : null;
      return {
        active,
        peak: reading?.peak ?? 0,
        rms: reading?.rms ?? 0,
      };
    },
    isHovered ? areActiveMeterStatesEqual : areActiveMeterStatesQuantizedEqual,
  );
  const meterPeak = meter?.peak ?? 0;
  const meterRms = meter?.rms ?? 0;
  const isInactive = meter?.active === false;

  return (
    <FaderMeter
      peak={meterPeak}
      rms={meterRms}
      muted={muted}
      gateReducing={active && gateReducing}
      compressorReducing={active && compressorReducing}
      className={isInactive ? "opacity-60" : undefined}
      showTooltip={!isInactive}
      tooltipOnlyOnHover
      onHoverChange={setIsHovered}
    />
  );
}
