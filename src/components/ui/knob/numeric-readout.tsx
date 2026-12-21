import { useControlValidity } from "./context";
import { useRef, useState } from "react";
import { menuRef, type ActionMenu } from "../actions/menu";
import { applyValue } from "./apply-value";
import { valueMenu } from "./value-actions";
import { controlRange, parseControl, type ControlId, type NumericInput } from "./control";
import { mixRevision } from "@/services/latest-write";

// The draft is local. Escape, blur and a different mix never write a value.
export function NumericReadout({
  control,
  label,
  text,
  entry,
  disabled,
  detail,
  menu,
}: {
  control: ControlId;
  label: string;
  text: string;
  entry: NumericInput;
  disabled: boolean;
  detail?: string;
  menu?: () => ActionMenu;
}) {
  const [draft, setDraft] = useState<{
    text: string;
    revision: number;
    original: number;
    target: string;
  } | null>(null);
  const button = useRef<HTMLButtonElement | null>(null);
  const capture = useControlValidity(control, label, detail, entry, disabled);
  const target = () => JSON.stringify([control, label, detail, entry.min, entry.max]);
  const spec = { id: control, label, entry, disabled, detail };
  if (
    draft &&
    (disabled ||
      draft.target !== target() ||
      draft.revision !== mixRevision() ||
      entry.value !== draft.original)
  ) {
    setDraft(null);
  }
  // A review dialog or a synchronous mixer update can unmount the input
  // before Enter resolves. Wait for WebKit to release focus, then restore it
  // only if the operator hasn't already moved to a different control.
  const finish = () => {
    setDraft(null);
    requestAnimationFrame(() => {
      if (document.activeElement === document.body) button.current?.focus({ preventScroll: true });
    });
  };
  if (draft === null)
    return (
      <button
        type="button"
        ref={(node) => {
          button.current = node;
          const remove = menuRef(menu ?? (() => valueMenu({ ...spec, valid: capture() })))(node);
          return () => {
            button.current = null;
            remove?.();
          };
        }}
        className="numeric-readout"
        data-control={control}
        aria-description="Click to type a value. Press Enter to apply."
        aria-label={"Edit " + label + " · " + text}
        disabled={disabled}
        onClick={() =>
          setDraft({
            text: String(Number(entry.value.toFixed(3))),
            revision: mixRevision(),
            original: entry.value,
            target: target(),
          })
        }
      >
        {text}
      </button>
    );
  const number = parseControl(draft.text, control, entry);
  return (
    <input
      className="numeric-readout"
      autoFocus
      inputMode="decimal"
      aria-label={label + " value"}
      aria-invalid={number === null}
      title={controlRange(control, entry) + " · Enter to apply · Escape to cancel"}
      value={draft.text}
      onFocus={(e) => e.target.select()}
      onChange={(e) => setDraft({ ...draft, text: e.target.value })}
      onBlur={() => setDraft(null)}
      onKeyDown={async (e) => {
        e.stopPropagation();
        if (e.nativeEvent.isComposing) return;
        if (e.key === "Escape") {
          e.preventDefault();
          finish();
        }
        if (e.key === "Enter") {
          e.preventDefault();
          if (number === null) return;
          const valid = capture();
          const applied = await applyValue({ ...spec, valid }, number, draft.revision);
          if (applied || (valid() && draft.revision === mixRevision())) finish();
        }
      }}
    />
  );
}
