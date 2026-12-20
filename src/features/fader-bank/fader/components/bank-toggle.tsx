import { useEffect } from "react";
import {
  ArrowsInLineHorizontalIcon,
  ArrowsOutLineHorizontalIcon,
} from "@phosphor-icons/react/dist/ssr";
import { useFaderBankStore } from "../../stores/fader-bank-store";

export function BankToggle() {
  const expanded = useFaderBankStore((s) => s.expanded);
  const setExpanded = useFaderBankStore((s) => s.setExpanded);
  const Icon = expanded ? ArrowsInLineHorizontalIcon : ArrowsOutLineHorizontalIcon;
  const label = expanded ? "Return to console" : "Expand bank to 16 faders";

  useEffect(() => {
    const key = (event: KeyboardEvent) => {
      if (
        event.defaultPrevented ||
        event.repeat ||
        event.isComposing ||
        !event.shiftKey ||
        event.metaKey ||
        event.altKey ||
        event.ctrlKey ||
        event.code !== "KeyF" ||
        // WebKit can target body between the last and first modal controls.
        document.querySelector('dialog[open], [aria-modal="true"]') ||
        (event.target instanceof Element &&
          event.target.closest(
            'input, textarea, select, [contenteditable], dialog, [role="dialog"], [role="menu"], [role="listbox"]',
          ))
      )
        return;
      event.preventDefault();
      setExpanded(!expanded);
    };
    window.addEventListener("keydown", key);
    return () => window.removeEventListener("keydown", key);
  }, [expanded, setExpanded]);

  return (
    <button
      type="button"
      data-keep-bank
      aria-pressed={expanded}
      aria-keyshortcuts="Shift+F"
      aria-label={label}
      title={label + " (Shift F)"}
      onClick={() => setExpanded(!expanded)}
    >
      <Icon size={15} weight="bold" />
      <span>{expanded ? "Console" : "16 faders"}</span>
    </button>
  );
}
