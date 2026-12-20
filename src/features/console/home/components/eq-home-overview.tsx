import { processorMenu } from "@/features/actions/processing-menu";
import { menuRef } from "@/components/ui/actions/menu";
import { useConsoleStore } from "@/features/console/stores/console-store";
import { useEngineStore } from "@/features/engine/stores/engine-store";
import { EqCurve } from "@/features/eq/components/eq-curve";
import { BAND_COLORS } from "@/features/eq/constants";
import { hasGain, ratioAt, gainY } from "@/features/eq/response";
import { getProcessingStrip, type ProcessingTarget } from "../processing-target";
import { StagePlaceholder } from "./stage-placeholder";

export function EqHomeOverview({ target }: { target: ProcessingTarget }) {
  const bands = useEngineStore((s) => getProcessingStrip(s.state, target)?.eq_bands);
  if (!bands || !target) return <StagePlaceholder label="EQ" className="h-full w-full" />;
  const active = bands.filter((b) => b.enabled).length;
  return (
    <button
      ref={menuRef(() => processorMenu(target, "eq"))}
      type="button"
      className="screen-block graph-overview"
      onClick={() => useConsoleStore.getState().setActiveHomeTab("eq")}
    >
      <span className="screen-caption">
        Equalizer{" "}
        <span>
          {active ? active + " active" : "All bypassed"} <b aria-hidden="true">›</b>
        </span>
      </span>
      <div className="eq-mini">
        <div>
          <EqCurve bands={bands} />
          {bands.map(
            (band, i) =>
              band.enabled && (
                <i
                  key={i}
                  style={{
                    left: ratioAt(band.frequency_hz) * 100 + "%",
                    top: gainY(hasGain(band.band_type) ? band.gain_db : 0) + "%",
                    background: BAND_COLORS[i],
                  }}
                />
              ),
          )}
        </div>
      </div>
    </button>
  );
}
