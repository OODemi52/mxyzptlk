import { createContext, useLayoutEffect, useRef } from "react";
import type { ControlId, NumericInput } from "./control";

export const ControlScope = createContext<string | undefined>(undefined);

// A context editor can outlive its original strip, or a change can arrive
// while its review is open. Compare committed React values, not a draft.
export function useControlValidity(
  control: ControlId,
  label: string,
  detail: string | undefined,
  { value, min, max }: NumericInput,
  disabled: boolean,
) {
  const live = useRef<(() => boolean) | null>(null);
  useLayoutEffect(() => {
    live.current = () => !disabled;
    return () => {
      live.current = null;
    };
  }, [control, label, detail, min, max, value, disabled]);

  // Called only in the menu-open or Enter event, never during render.
  return () => {
    const active = live.current;
    return () => active !== null && active === live.current && active();
  };
}
