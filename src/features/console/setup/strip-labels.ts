import type { KeyboardEvent } from "react";

import type { StripLabel } from "@/features/routing/types";

export type LabelTab = "color" | "icon";

export function editedLabel(
  current: StripLabel,
  draft: Partial<StripLabel>,
  defaultName: string,
): Partial<StripLabel> {
  const changes: Partial<StripLabel> = {};
  if (draft.name !== undefined) {
    const name = draft.name.trim() || defaultName;
    if (name !== current.name) changes.name = name;
  }
  if (draft.color && draft.color !== current.color) changes.color = draft.color;
  if (draft.icon && draft.icon !== current.icon) changes.icon = draft.icon;
  return changes;
}

export function recentChoices<T extends string>(
  allowed: readonly T[],
  previous: unknown,
  choice?: T,
) {
  const values = Array.isArray(previous) ? previous : [];
  return [...new Set([choice, ...values])]
    .filter((value): value is T => allowed.includes(value) && value !== "None")
    .slice(0, 4);
}

// Give each grid a single Tab stop. Arrows move focus without changing the mix.
// Measure only on a key press so resizing the window never needs a listener.
export function moveGridFocus(event: KeyboardEvent<HTMLDivElement>) {
  if (event.metaKey || event.altKey || event.ctrlKey || event.shiftKey) return;
  if (!(event.target instanceof HTMLButtonElement)) return;
  const buttons = Array.from(event.currentTarget.querySelectorAll("button"));
  const index = buttons.indexOf(event.target);
  const columns = getComputedStyle(event.currentTarget).gridTemplateColumns.split(" ").length;
  const moves: Record<string, number> = {
    ArrowDown: index + columns,
    ArrowUp: index - columns,
    ArrowLeft: index - 1,
    ArrowRight: index + 1,
    Home: 0,
    End: buttons.length - 1,
  };
  const next = moves[event.key];
  if (next === undefined) return;
  event.preventDefault();
  event.stopPropagation();
  buttons[Math.max(0, Math.min(next, buttons.length - 1))]?.focus();
}
