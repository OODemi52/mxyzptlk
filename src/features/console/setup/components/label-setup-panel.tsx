import { useMemo, useState } from "react";
import { Button, Card, Input } from "@heroui/react";

import { getStripColorTokens, STRIP_COLOR_ORDER } from "@/features/routing/strip-colors";
import {
  getBusDisplayColor,
  getBusDisplayIcon,
  getBusDisplayName,
  getChannelDisplayColor,
  getChannelDisplayIcon,
  getChannelDisplayName,
  getDefaultBusName,
  getDefaultChannelName,
} from "@/features/routing/strip-identity";
import {
  getStripIconLabel,
  STRIP_ICON_ORDER,
  StripIconGlyph,
} from "@/features/routing/strip-icons";
import { useSelectionStore } from "@/features/selection/stores/selection-store";
import { useRoutingStore } from "@/features/routing/stores/routing-store";
import type { StripColor, StripIcon } from "@/features/routing/types";

type EditableStripTarget = { kind: "channel"; index: number } | { kind: "bus"; index: number };

type EditableStripEntry = {
  key: string;
  target: EditableStripTarget;
  shortLabel: string;
  currentName: string;
  defaultName: string;
  color: StripColor;
  icon: StripIcon;
};

function toEntryKey(target: EditableStripTarget): string {
  return `${target.kind}:${target.index}`;
}

function StripNameEditor({
  entry,
  onCommit,
}: {
  entry: EditableStripEntry;
  onCommit: (name: string) => void;
}) {
  const [draftName, setDraftName] = useState(entry.currentName);

  const commitName = () => {
    const trimmedName = draftName.trim();
    const nextName = trimmedName.length > 0 ? trimmedName : entry.defaultName;
    onCommit(nextName);
    setDraftName(nextName);
  };

  return (
    <Input
      aria-label="Strip name"
      className="h-8 min-w-0 flex-1 rounded border border-zinc-700 bg-zinc-950 px-1 text-[0.65rem] font-semibold uppercase text-ink-muted outline-none focus:ring-0"
      value={draftName}
      maxLength={24}
      onChange={(event) => setDraftName(event.target.value)}
      onBlur={commitName}
      onKeyDown={(event) => {
        if (event.key === "Enter") {
          event.preventDefault();
          commitName();
        }
        if (event.key === "Escape") {
          event.preventDefault();
          setDraftName(entry.currentName);
        }
      }}
    />
  );
}

export function LabelSetupPanel() {
  const snapshot = useRoutingStore((store) => store.snapshot);
  const setChannelName = useRoutingStore((store) => store.setChannelName);
  const setChannelColor = useRoutingStore((store) => store.setChannelColor);
  const setChannelIcon = useRoutingStore((store) => store.setChannelIcon);
  const setBusName = useRoutingStore((store) => store.setBusName);
  const setBusColor = useRoutingStore((store) => store.setBusColor);
  const setBusIcon = useRoutingStore((store) => store.setBusIcon);

  const entries = useMemo<EditableStripEntry[]>(() => {
    if (!snapshot) {
      return [];
    }

    const channelEntries = snapshot.channel_routes.map((route, index) => ({
      key: toEntryKey({ kind: "channel", index }),
      target: { kind: "channel", index } as const,
      shortLabel: `CH ${index + 1}`,
      currentName: getChannelDisplayName(route, index),
      defaultName: getDefaultChannelName(index),
      color: getChannelDisplayColor(route),
      icon: getChannelDisplayIcon(route),
    }));

    const busEntries = snapshot.buses.map((bus, index) => ({
      key: toEntryKey({ kind: "bus", index }),
      target: { kind: "bus", index } as const,
      shortLabel: `BUS ${index + 1}`,
      currentName: getBusDisplayName(bus, index),
      defaultName: getDefaultBusName(index),
      color: getBusDisplayColor(bus),
      icon: getBusDisplayIcon(bus),
    }));

    return [...channelEntries, ...busEntries];
  }, [snapshot]);

  const [selectedKey, setSelectedKey] = useState(() => {
    const target = useSelectionStore.getState().selectedTarget;
    return target.kind === "master" ? "channel:0" : toEntryKey(target);
  });
  const [pickerTab, setPickerTab] = useState<"color" | "icon">("color");

  const selectedEntry =
    entries.find((entry) => entry.key === selectedKey) ?? entries[0] ?? null;

  const setColor = (color: StripColor) => {
    if (!selectedEntry) {
      return;
    }
    if (selectedEntry.target.kind === "channel") {
      setChannelColor(selectedEntry.target.index, color);
      return;
    }
    setBusColor(selectedEntry.target.index, color);
  };

  const setIcon = (icon: StripIcon) => {
    if (!selectedEntry) {
      return;
    }
    if (selectedEntry.target.kind === "channel") {
      setChannelIcon(selectedEntry.target.index, icon);
      return;
    }
    setBusIcon(selectedEntry.target.index, icon);
  };

  if (!snapshot) {
    return (
      <div className="flex min-h-48 items-center justify-center rounded-md border border-zinc-800 bg-zinc-950/60 text-sm text-ink-muted">
        Loading strip labels...
      </div>
    );
  }

  return (
    <div className="strip-editor">
      <div className="strip-index">
        {(["channel", "bus"] as const).map((kind) => (
          <div key={kind} className="flex min-h-0 flex-col gap-1">
            <h3 className="screen-caption">{kind === "channel" ? "Channels" : "Buses"}</h3>
            <div className="grid flex-1 grid-cols-4 gap-1">
              {entries
                .filter((entry) => entry.target.kind === kind)
                .map((entry) => (
                  <button
                    key={entry.key}
                    type="button"
                    title={entry.currentName}
                    aria-pressed={entry.key === selectedEntry?.key}
                    aria-label={`${entry.shortLabel} · ${entry.currentName}`}
                    onClick={() => setSelectedKey(entry.key)}
                    style={{ borderBottomColor: getStripColorTokens(entry.color).accent }}
                  >
                    {entry.target.index + 1}
                  </button>
                ))}
            </div>
          </div>
        ))}
      </div>
      <Card className="flex min-h-0 flex-col gap-2 overflow-hidden bg-zinc-950/70 py-4">
        {selectedEntry ? (
          <>
            <span className="screen-caption">{selectedEntry.shortLabel} · Label</span>
            <div className="flex items-center gap-2 w-full">
              <div className="label-toolbar flex w-full gap-2">
                <StripNameEditor
                  key={`${selectedEntry.key}:${selectedEntry.currentName}`}
                  entry={selectedEntry}
                  onCommit={(nextName) => {
                    if (selectedEntry.target.kind === "channel") {
                      setChannelName(selectedEntry.target.index, nextName);
                    } else {
                      setBusName(selectedEntry.target.index, nextName);
                    }
                  }}
                />
                <div className="grid shrink-0 grid-cols-2 gap-1 my-auto">
                  {(["color", "icon"] as const).map((tab) => {
                    const isActive = pickerTab === tab;
                    return (
                      <Button
                        key={tab}
                        onPress={() => setPickerTab(tab)}
                        className={[
                          "flex h-8 w-full items-center justify-center rounded-sm border px-3 text-[0.68rem] font-semibold uppercase tracking-[0.18em] transition-colors",
                          isActive
                            ? "bg-white/8 text-ink"
                            : "bg-black/20 text-ink-muted hover:bg-white/5",
                        ].join(" ")}
                        style={{
                          borderColor: isActive
                            ? "rgba(251,191,36,0.55)"
                            : "rgba(39,39,42,0.95)",
                          boxShadow: isActive ? "0 0 10px rgba(251,191,36,0.18)" : "none",
                        }}
                      >
                        {tab}
                      </Button>
                    );
                  })}
                </div>
              </div>
            </div>

            <div className="flex min-h-0 flex-1 flex-col gap-2 overflow-auto">
              <div className="flex min-h-0 flex-1 flex-col">
                <div className="h-full">
                  {pickerTab === "color" ? (
                    <div className="label-picker grid grid-cols-3 gap-1">
                      {STRIP_COLOR_ORDER.map((color) => {
                        const tokens = getStripColorTokens(color);
                        const isActive = selectedEntry.color === color;

                        return (
                          <Button
                            key={color}
                            aria-label={color}
                            aria-pressed={isActive}
                            onPress={() => setColor(color)}
                            className={[
                              "flex h-14 w-full flex-col items-center justify-center gap-1 rounded-md border text-[0.52rem] font-semibold uppercase tracking-[0.08em] transition",
                              isActive
                                ? "bg-white/8 text-ink"
                                : "bg-black/20 text-ink-muted hover:bg-white/5",
                            ].join(" ")}
                            style={{
                              borderColor: isActive ? tokens.border : "rgba(39,39,42,0.95)",
                              boxShadow: isActive ? `0 0 10px ${tokens.glow}` : "none",
                            }}
                          >
                            <span
                              className="h-6 w-6 shrink-0 rounded-sm border"
                              style={{
                                backgroundColor: tokens.accent,
                                borderColor: tokens.border,
                              }}
                            />
                            <span className="text-current">{color}</span>
                          </Button>
                        );
                      })}
                    </div>
                  ) : (
                    <div className="label-picker grid grid-cols-3 gap-1">
                      {STRIP_ICON_ORDER.map((icon) => {
                        const isActive = selectedEntry.icon === icon;

                        return (
                          <Button
                            key={icon}
                            aria-label={getStripIconLabel(icon)}
                            aria-pressed={isActive}
                            onPress={() => setIcon(icon)}
                            className={[
                              "flex h-14 w-full flex-col items-center justify-center gap-1 rounded-md border text-[0.52rem] font-semibold uppercase tracking-[0.08em] text-ink transition",
                              isActive
                                ? "border-amber-400/60 bg-amber-500/12 shadow-[0_0_10px_rgba(251,191,36,0.28)]"
                                : "border-zinc-800 bg-zinc-950/60 hover:bg-white/5",
                            ].join(" ")}
                          >
                            {icon === "None" ? (
                              <span className="text-[0.7rem] text-ink-muted">Off</span>
                            ) : (
                              <StripIconGlyph icon={icon} size={18} />
                            )}
                            <span className="icon-name">{getStripIconLabel(icon)}</span>
                          </Button>
                        );
                      })}
                    </div>
                  )}
                </div>
              </div>
            </div>
          </>
        ) : null}
      </Card>
    </div>
  );
}
