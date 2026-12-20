import { useState } from "react";

import { useEngineStore } from "../../../engine/stores/engine-store";
import { FaderMeter } from "../../fader/components/fader-meter";
import { areMeterStatesEqual, areMeterStatesQuantizedEqual } from "../../utils/meter";

const ZERO_METER = { peak: 0, rms: 0 };

export function BusStripMeter({ index }: { index: number }) {
  const [isHovered, setIsHovered] = useState(false);
  const muted = useEngineStore((store) => store.state?.buses[index]?.muted ?? false);
  const gateReducing = useEngineStore((s) => (s.signal?.expander.buses[index] ?? 0) < 0);
  const compressorReducing = useEngineStore(
    (s) => (s.signal?.compressor.buses[index] ?? 0) < 0,
  );
  const meter = useEngineStore(
    (store) => store.signal?.levels.buses[index] ?? ZERO_METER,
    isHovered ? areMeterStatesEqual : areMeterStatesQuantizedEqual,
  );

  return (
    <FaderMeter
      peak={meter?.peak ?? 0}
      rms={meter?.rms ?? 0}
      muted={muted}
      gateReducing={gateReducing}
      compressorReducing={compressorReducing}
      showTooltip
      tooltipOnlyOnHover
      onHoverChange={setIsHovered}
    />
  );
}
