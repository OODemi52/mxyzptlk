import { useEffect, useState } from "react";
import { Input } from "@heroui/react";
import { ArrowCounterClockwiseIcon } from "@phosphor-icons/react/dist/ssr";

import { StripScribbleLabel } from "@/features/fader-bank/fader/components/strip-scribble-label";
import { getStripColorTokens } from "@/features/routing/strip-colors";
import {
  getDefaultBusName,
  getDefaultChannelName,
  getResolvedSelectionIdentity,
} from "@/features/routing/strip-identity";
import { getStripIconLabel, StripIconGlyph } from "@/features/routing/strip-icons";
import { useRoutingStore } from "@/features/routing/stores/routing-store";
import type { StripLabel, StripTarget } from "@/features/routing/types";
import { subscribeMixChanges } from "@/services/latest-write";
import { useRecentLabels } from "../recent-labels";
import { editedLabel, type LabelTab } from "../strip-labels";
import { ColorPicker, IconPicker } from "./label-picker";
import "../labels.css";

type Props = {
  target: StripTarget;
  tab: LabelTab;
  onTabChange: (tab: LabelTab) => void;
  dialog?: {
    saving: boolean;
    setSaving: (saving: boolean) => void;
    onClose: () => void;
  };
};

export function StripLabelEditor({ target, tab, onTabChange, dialog }: Props) {
  const snapshot = useRoutingStore((store) => store.snapshot);
  const setLabel = useRoutingStore((store) => store.setStripLabel);
  const remember = useRecentLabels((state) => state.remember);
  const [draft, setDraft] = useState<Partial<StripLabel>>({});
  const [failed, setFailed] = useState(false);
  const close = dialog?.onClose;

  useEffect(
    () =>
      subscribeMixChanges(() => {
        setDraft({});
        close?.();
      }),
    [close],
  );

  const channel = target.kind === "channel";
  const current = getResolvedSelectionIdentity(snapshot, target);
  const defaultName = channel
    ? getDefaultChannelName(target.index)
    : getDefaultBusName(target.index);
  const label = { ...current, ...draft };
  const changes = editedLabel(current, draft, defaultName);
  const changed = Object.keys(changes).length > 0;

  if (!(channel ? snapshot?.channel_routes : snapshot?.buses)?.[target.index]) {
    return <p role="alert">This strip is unavailable.</p>;
  }

  const save = async (patch: Partial<StripLabel>) => {
    if (dialog?.saving) return;
    dialog?.setSaving(true);
    const ok = await setLabel(target, patch);
    if (ok) remember(patch);
    if (dialog) {
      if (ok) dialog.onClose();
      else {
        dialog.setSaving(false);
        setFailed(true);
      }
    }
  };

  // Setup is a live editor. In the quick dialog the same controls only
  // update the preview until Save, so Escape never writes a partial label.
  const choose = (patch: Partial<StripLabel>) => {
    if (dialog) setDraft((previous) => ({ ...previous, ...patch }));
    else void save(patch);
  };

  const commitName = () => {
    if (dialog || draft.name === undefined) return;
    setDraft({});
    if (changes.name !== undefined) void save(changes);
  };

  return (
    <div className="label-editor-shell">
      <fieldset className="label-editor" disabled={dialog?.saving}>
        <div className="label-header">
          {dialog && (
            <StripScribbleLabel
              name={label.name.trim() || defaultName}
              color={label.color}
              icon={label.icon}
            />
          )}
          <div>
            <div className="label-summary">
              <strong>
                {label.secondaryLabel}
                {dialog && " · Label"}
              </strong>
              <span>
                <i style={{ backgroundColor: getStripColorTokens(label.color).accent }} />
                {label.color}
              </span>
              <span>
                <StripIconGlyph icon={label.icon} />
                {getStripIconLabel(label.icon)}
              </span>
            </div>
            <div className="label-name">
              <Input
                aria-label="Strip name"
                autoFocus={Boolean(dialog)}
                autoComplete="off"
                autoCorrect="off"
                autoCapitalize="none"
                spellCheck={false}
                value={label.name}
                placeholder={defaultName}
                maxLength={24}
                onChange={(event) => setDraft({ ...draft, name: event.target.value })}
                onFocus={dialog ? (event) => event.target.select() : undefined}
                onBlur={commitName}
                onKeyDown={(event) => {
                  if (event.nativeEvent.isComposing) return;
                  if (event.key === "Enter") {
                    event.preventDefault();
                    if (!dialog) event.currentTarget.blur();
                    else if (changed) void save(changes);
                    else dialog.onClose();
                  }
                  if (event.key === "Escape" && !dialog) {
                    event.preventDefault();
                    event.stopPropagation();
                    setDraft({});
                  }
                }}
              />
              <button
                type="button"
                title={`Use default name · ${defaultName}`}
                aria-label={`Use default name ${defaultName}`}
                onPointerDown={(event) => event.preventDefault()}
                onClick={() => {
                  if (!dialog) setDraft({});
                  choose({ name: defaultName });
                }}
              >
                <ArrowCounterClockwiseIcon aria-hidden="true" size={14} weight="bold" />
              </button>
            </div>
          </div>
        </div>
        <div className="label-tabs" role="group" aria-label="Label controls">
          <button type="button" aria-pressed={tab === "color"} onClick={() => onTabChange("color")}>
            Color
          </button>
          <button type="button" aria-pressed={tab === "icon"} onClick={() => onTabChange("icon")}>
            Icon
          </button>
        </div>
        {tab === "color" ? (
          <ColorPicker value={label.color} onChange={(color) => choose({ color })} />
        ) : (
          <IconPicker value={label.icon} onChange={(icon) => choose({ icon })} />
        )}
        {dialog && (
          <footer>
            {failed && <span role="alert">Couldn’t save. Try again.</span>}
            <button type="button" onClick={dialog.onClose}>
              Cancel
            </button>
            <button type="button" disabled={!changed} onClick={() => void save(changes)}>
              {dialog.saving ? "Saving…" : "Save"}
            </button>
          </footer>
        )}
      </fieldset>
    </div>
  );
}
