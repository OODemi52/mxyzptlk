import { useState } from "react";

export type NumericInput = {
  value: number;
  min: number;
  max: number;
  commit: (value: number) => void;
};

// A typed value only reaches the mixer on Enter. Blur and Escape cancel the edit.
export function NumericReadout({
  label,
  text,
  entry,
  disabled,
}: {
  label: string;
  text: string;
  entry: NumericInput;
  disabled: boolean;
}) {
  const [draft, setDraft] = useState<string | null>(null);
  const number = Number(draft);
  const valid =
    draft?.trim() !== "" && Number.isFinite(number) && number >= entry.min && number <= entry.max;
  if (draft === null || disabled)
    return (
      <button
        type="button"
        className="numeric-readout"
        title={"Type " + label + " · Enter to apply"}
        aria-label={"Edit " + label + " · " + text}
        disabled={disabled}
        onClick={() => setDraft(String(Number(entry.value.toFixed(3))))}
      >
        {text}
      </button>
    );
  return (
    <input
      className="numeric-readout"
      autoFocus
      inputMode="decimal"
      aria-label={label + " value"}
      aria-invalid={!valid}
      title={"Enter " + entry.min + " to " + entry.max + " · Enter to apply · Escape to cancel"}
      value={draft}
      onFocus={(e) => e.target.select()}
      onChange={(e) => setDraft(e.target.value)}
      onBlur={() => setDraft(null)}
      onKeyDown={(e) => {
        e.stopPropagation();
        if (e.key === "Escape") setDraft(null);
        if (e.key === "Enter" && valid) {
          entry.commit(number);
          setDraft(null);
        }
      }}
    />
  );
}
