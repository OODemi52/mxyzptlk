import { menuRef } from "@/components/ui/actions/menu";
import { effectMenu, openEffect } from "@/features/effects/effect-actions";
import { names, returnState, slots } from "@/features/effects/rack";
import { useEngineStore } from "@/features/engine/stores/engine-store";
import { useRoutingStore } from "@/features/routing/stores/routing-store";
import { PeakLanes } from "./peak-lanes";

function ReturnMeter({ kind }: { kind: (typeof slots)[number] }) {
  const fx = useEngineStore((s) => s.state?.[kind]);
  const bus = useRoutingStore((s) => s.snapshot?.buses[fx?.bus_index ?? -1]);
  if (!fx || !bus) return <div className="screen-block">{names[kind]} unavailable</div>;
  const state = returnState(kind, fx.enabled, bus.to_master);
  const status =
    state === "on"
      ? fx.return_gain_db.toFixed(1) + " dB"
      : state === "blocked"
        ? "Direct LR"
        : "Bypassed";

  return (
    <button
      type="button"
      className="screen-block return-meter"
      aria-label={"Open " + names[kind] + " · Bus " + (fx.bus_index + 1) + " · " + status}
      aria-description="Post-fader bus peak and wet return peaks before Main LR"
      ref={menuRef(() => effectMenu(kind))}
      onClick={() => openEffect(kind)}
    >
      <div className="return-summary">
        <strong>
          {names[kind]} <span aria-hidden="true">›</span>
        </strong>
        <span className="truncate" title={bus.name}>
          Bus {fx.bus_index + 1}
        </span>
        <span data-on={state === "on"}>{status}</span>
      </div>
      <PeakLanes source={kind} bus={fx.bus_index} />
    </button>
  );
}

export function EffectMeters() {
  return (
    <div className="effect-meters">
      <div className="screen-caption">
        FX sends &amp; returns <span className="normal-case">Peak · dBFS</span>
      </div>
      {slots.map((kind) => (
        <ReturnMeter key={kind} kind={kind} />
      ))}
    </div>
  );
}
