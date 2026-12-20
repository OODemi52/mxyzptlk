import { useState } from "react";

import { getStripColorTokens } from "@/features/routing/strip-colors";
import { StripIconGlyph } from "@/features/routing/strip-icons";
import { getResolvedSelectionIdentity } from "@/features/routing/strip-identity";
import { useRoutingStore } from "@/features/routing/stores/routing-store";
import type { StripTarget } from "@/features/routing/types";
import { useSelectionStore } from "@/features/selection/stores/selection-store";
import { moveGridFocus, type LabelTab } from "../strip-labels";
import { StripLabelEditor } from "./strip-label-editor";

export function LabelSetupPanel() {
  const snapshot = useRoutingStore((store) => store.snapshot);
  const selection = useSelectionStore((store) => store.selectedTarget);
  const [tab, setTab] = useState<LabelTab>("color");
  const [override, setOverride] = useState<{
    selection: typeof selection;
    target: StripTarget;
  }>();

  if (!snapshot) return <p>Loading strip labels…</p>;

  // Follow a new hardware Select. Moving around this index should never
  // redirect the faders, inspector, or a pending sends-on-faders change.
  const chosen = override?.selection === selection ? override.target : selection;
  const target: StripTarget =
    chosen.kind !== "master" &&
    (chosen.kind === "channel" ? snapshot.channel_routes : snapshot.buses)[chosen.index]
      ? chosen
      : { kind: "channel", index: 0 };

  return (
    <div className="strip-editor">
      <div className="strip-index">
        {(["channel", "bus"] as const).map((kind) => {
          const entries = kind === "channel" ? snapshot.channel_routes : snapshot.buses;
          const title = kind === "channel" ? "Channels" : "Buses";
          return (
            <section key={kind}>
              <h3 className="screen-caption">{title}</h3>
              <div role="group" aria-label={title} onKeyDown={moveGridFocus}>
                {entries.map((_, index) => {
                  const item: StripTarget = { kind, index };
                  const label = getResolvedSelectionIdentity(snapshot, item);
                  const selected = target.kind === kind && target.index === index;
                  return (
                    <button
                      key={index}
                      type="button"
                      title={label.name}
                      tabIndex={selected || (target.kind !== kind && index === 0) ? 0 : -1}
                      aria-label={`${label.secondaryLabel} · ${label.name}`}
                      aria-pressed={selected}
                      onClick={() => setOverride({ selection, target: item })}
                      style={{ borderBottomColor: getStripColorTokens(label.color).accent }}
                    >
                      <StripIconGlyph icon={label.icon} />
                      {index + 1}
                    </button>
                  );
                })}
              </div>
            </section>
          );
        })}
      </div>
      <StripLabelEditor
        key={`${target.kind}:${target.index}`}
        target={target}
        tab={tab}
        onTabChange={setTab}
      />
    </div>
  );
}
