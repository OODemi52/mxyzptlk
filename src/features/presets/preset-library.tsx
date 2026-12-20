import { useState } from "react";
import {
  CaretRightIcon,
  CopyIcon,
  EyeIcon,
  FloppyDiskIcon,
  TrashIcon,
} from "@phosphor-icons/react/dist/ssr";
import { menuRef, showDialog, type ActionMenu } from "@/components/ui/actions/menu";
import { LibraryMenuButton } from "@/features/console/components/library-actions";
import { slots, names } from "@/features/effects/rack";
import { useRoutingStore } from "@/features/routing/stores/routing-store";
import { useSelectionStore } from "@/features/selection/stores/selection-store";
import { acknowledge } from "@/features/status/feedback";
import { reviewPreset, saveCurrent } from "./actions";
import { contextLabel } from "./capture";
import { oneToOne, startingPoints } from "./catalog";
import { DeletePreset } from "./dialogs";
import {
  type Preset,
  type PresetContext,
  type SavedPreset,
  forContext,
  scopeName,
  titles,
  stages,
} from "./model";
import { usePresets } from "./store";

function PresetRow({ item, ctx }: { item: Preset | SavedPreset; ctx: PresetContext | null }) {
  const saved = "savedAt" in item;
  const review = () => {
    if (ctx) reviewPreset(ctx, item);
  };
  const scope = scopeName(item.data);
  const build = (): ActionMenu => ({
    title: item.name,
    detail: scope + (saved ? " · Saved on this Mac" : " · Starting point"),
    valid: () => !saved || usePresets.getState().entries.includes(item),
    items: [
      { label: "Review changes…", icon: EyeIcon, disabled: !ctx, run: review },
      {
        label: "Copy preset",
        icon: CopyIcon,
        run: () => {
          usePresets.setState({ clipboard: item });
          acknowledge("Copied " + item.name);
        },
      },
      ...(saved
        ? [
            {
              label: "Delete preset…",
              icon: TrashIcon,
              divider: true,
              run: () => showDialog(<DeletePreset entry={item} />),
            },
          ]
        : []),
    ],
  });
  return (
    <div className="preset-row" ref={menuRef(build)}>
      <button
        disabled={!ctx}
        onClick={review}
        aria-label={"Review " + item.name}
        title={item.name + " · " + scope}
      >
        <strong className="truncate">{item.name}</strong>
        <span>{scope}</span>
        <CaretRightIcon weight="bold" size={13} />
      </button>
      <LibraryMenuButton name={item.name} build={build} disabled={false} />
    </div>
  );
}

export function PresetLibrary() {
  const { tab, scope, entries, warning } = usePresets();
  const [query, setQuery] = useState("");
  const target = useSelectionStore((s) => s.selectedTarget);
  const snapshot = useRoutingStore((s) => s.snapshot);
  const count = snapshot?.channel_sources.length ?? 0;
  const ctx: PresetContext | null =
    tab === "strip"
      ? target.kind === "master"
        ? null
        : { kind: "strip", target, scope }
      : tab === "inputs"
        ? { kind: "inputs" }
        : { kind: "effect", effect: tab };
  const label = ctx ? contextLabel(ctx) : "Select a channel or bus";
  const compatible = (p: Preset) => {
    if (!p.name.toLowerCase().includes(query.trim().toLowerCase())) return false;
    return ctx
      ? !!forContext(p.data, ctx)
      : p.data.kind === "strip" && (scope === "all" || !!p.data.settings[scope]);
  };
  const saved = entries.filter(compatible);
  const examples = (tab === "inputs" ? [oneToOne(count)] : startingPoints).filter(compatible);
  return (
    <div className="preset-library">
      <div role="group" className="preset-tabs" aria-label="Preset type">
        {(["strip", ...slots, "inputs"] as const).map((key) => (
          <button
            key={key}
            aria-pressed={tab === key}
            onClick={() => {
              usePresets.setState({ tab: key, scope: "all" });
              setQuery("");
            }}
          >
            {key === "strip" ? "Strip" : key === "inputs" ? "Input patch" : names[key]}
          </button>
        ))}
      </div>
      <div className="preset-destination">
        <div>
          <small>{tab === "inputs" ? "Source map" : "Destination"}</small>
          <strong className="truncate" title={label}>
            {label}
          </strong>
        </div>
        <button type="button" onClick={() => ctx && saveCurrent(ctx)} disabled={!ctx || !!warning}>
          <FloppyDiskIcon weight="bold" size={14} />{" "}
          {tab === "inputs" ? "Save live patch" : "Save current"}
        </button>
      </div>
      <div className="preset-tools">
        {tab === "strip" && (
          <div role="group" className="preset-tabs" aria-label="Recall scope">
            {(["all", ...stages] as const).map((k) => (
              <button
                key={k}
                aria-pressed={scope === k}
                onClick={() => usePresets.setState({ scope: k })}
              >
                {k === "all" ? "All" : titles[k]}
              </button>
            ))}
          </div>
        )}
        <input
          aria-label="Find a preset"
          type="search"
          placeholder="Find a preset"
          value={query}
          onChange={(e) => setQuery(e.target.value)}
        />
      </div>
      {warning && <p role="alert">{warning}</p>}
      <div className="preset-results" tabIndex={0} role="region" aria-label="Presets">
        {saved.length > 0 && <h3>On this Mac</h3>}
        {saved.map((entry) => (
          <PresetRow key={"local" + entry.name} item={entry} ctx={ctx} />
        ))}
        {examples.length > 0 && <h3>Starting points</h3>}
        {examples.map((entry) => (
          <PresetRow key={entry.name} item={entry} ctx={ctx} />
        ))}
        {!examples.length && !saved.length && <p>No matching presets.</p>}
      </div>
      <p>
        {tab === "strip"
          ? scope === "all"
            ? "Choose a row to review. Faders, mute and routing stay as set."
            : "Only " + titles[scope] + " will be recalled, even from a full strip."
          : tab === "inputs"
            ? "Review assignments in Routing before applying them."
            : "Tone only. The feed bus, level and bypass stay as set."}
      </p>
    </div>
  );
}
