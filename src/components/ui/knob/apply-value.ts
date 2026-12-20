import { areWritesPaused, mixRevision } from "@/services/latest-write";
import { reviewChange } from "../actions/menu";
import { formatControl, riskyChange, type ControlId, type NumericInput } from "./control";

export type ControlSpec = {
  id: ControlId;
  label: string;
  entry: NumericInput;
  disabled?: boolean;
  reset?: number;
  detail?: string;
  valid?: () => boolean;
};

export async function applyValue(spec: ControlSpec, value: number, revision: number) {
  const { id, label, entry } = spec;
  const valid = () =>
    !spec.disabled &&
    !areWritesPaused() &&
    mixRevision() === revision &&
    Number.isFinite(value) &&
    value >= entry.min &&
    value <= entry.max &&
    (!spec.valid || spec.valid());
  if (!valid()) return false;
  if (riskyChange(id, entry.value, value)) {
    const change = formatControl(entry.value, id) + " → " + formatControl(value, id);
    if (
      !(await reviewChange({
        title: label + " · " + change,
        detail: spec.detail,
        message:
          id === "ceiling" && value >= -0.05
            ? "This leaves almost no headroom below full scale. The limiter still catches sample peaks."
            : "This can raise the live level by more than 6 dB. Check the destination before applying.",
        accept: "Apply change",
      }))
    )
      return false;
  }
  if (!valid()) return false;
  entry.commit(value);
  return true;
}
