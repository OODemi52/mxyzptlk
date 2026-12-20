import { useLayoutEffect, useRef, useState } from "react";
import { Input } from "@heroui/react";
import {
  CheckIcon,
  ClockCounterClockwiseIcon,
  MagnifyingGlassIcon,
  ProhibitIcon,
  XIcon,
} from "@phosphor-icons/react/dist/ssr";

import { getStripColorTokens, STRIP_COLOR_ORDER } from "@/features/routing/strip-colors";
import { filterIconSections, getStripIconLabel } from "@/features/routing/strip-icon-catalog";
import { StripIconGlyph } from "@/features/routing/strip-icons";
import type { StripColor, StripIcon } from "@/features/routing/types";
import { useRecentLabels } from "../recent-labels";
import { moveGridFocus } from "../strip-labels";

type PickerProps<T> = { value: T; onChange: (next: T) => void };

function RecentLabel({ empty }: { empty: boolean }) {
  return (
    <span>
      <ClockCounterClockwiseIcon aria-hidden="true" weight="bold" />
      Recent{empty ? "  —" : ""}
    </span>
  );
}

export function ColorPicker({ value, onChange }: PickerProps<StripColor>) {
  const recent = useRecentLabels((state) => state.colors);
  return (
    <>
      <div
        className="label-colors"
        role="group"
        aria-label="Strip colors"
        onKeyDown={moveGridFocus}
      >
        {STRIP_COLOR_ORDER.map((color) => (
          <button
            key={color}
            type="button"
            aria-label={color}
            title={color}
            aria-pressed={value === color}
            tabIndex={value === color ? 0 : -1}
            onClick={() => onChange(color)}
          >
            <span style={{ backgroundColor: getStripColorTokens(color).accent }}>
              {value === color && <CheckIcon aria-hidden="true" weight="bold" />}
            </span>
            {color}
          </button>
        ))}
      </div>
      <div className="label-recent" role="group" aria-label="Recent colors">
        <RecentLabel empty={!recent.length} />
        {recent.map((color) => (
          <button
            key={color}
            type="button"
            title={color}
            aria-label={`Recent color ${color}`}
            aria-pressed={value === color}
            onClick={() => onChange(color)}
          >
            <span style={{ backgroundColor: getStripColorTokens(color).accent }} />
          </button>
        ))}
      </div>
    </>
  );
}

export function IconPicker({ value, onChange }: PickerProps<StripIcon>) {
  const recent = useRecentLabels((state) => state.icons);
  const [query, setQuery] = useState("");
  const sections = filterIconSections(query);
  const list = useRef<HTMLDivElement>(null);
  const input = useRef<HTMLInputElement>(null);

  useLayoutEffect(() => {
    const current = list.current?.querySelector('[aria-pressed="true"]');
    current?.scrollIntoView({ block: "nearest" });
  }, []);

  const search = (text: string) => {
    if (list.current) list.current.scrollTop = 0;
    setQuery(text);
  };

  return (
    <>
      <div className="label-icons">
        <div className="label-filter">
          <div>
            <MagnifyingGlassIcon aria-hidden="true" weight="bold" />
            <Input
              ref={input}
              aria-label="Search strip icons"
              placeholder="Search icons"
              value={query}
              autoCapitalize="none"
              autoCorrect="off"
              spellCheck={false}
              onChange={(event) => search(event.target.value)}
              onKeyDown={(event) => {
                if (event.nativeEvent.isComposing) return;
                if (event.key === "Enter") {
                  event.preventDefault();
                  const match = sections[0]?.icons[0];
                  if (match && query.trim()) onChange(match);
                }
                if (event.key === "ArrowDown") {
                  event.preventDefault();
                  list.current?.querySelector("button")?.focus();
                }
                if (event.key === "Escape" && query) {
                  event.preventDefault();
                  event.stopPropagation();
                  search("");
                }
              }}
            />
            {query && (
              <button
                type="button"
                aria-label="Clear icon search"
                onClick={() => {
                  search("");
                  input.current?.focus();
                }}
              >
                <XIcon weight="bold" aria-hidden="true" />
              </button>
            )}
          </div>
          <button type="button" aria-pressed={value === "None"} onClick={() => onChange("None")}>
            <ProhibitIcon aria-hidden="true" weight="bold" /> No icon
          </button>
        </div>
        <div className="label-sections" ref={list}>
          {sections.map(({ name, icons }) => {
            const focus = icons.includes(value) ? value : icons[0];
            return (
              <div key={name}>
                <h4>{name}</h4>
                <div
                  className="label-glyphs"
                  role="group"
                  aria-label={name}
                  onKeyDown={moveGridFocus}
                >
                  {icons.map((icon) => (
                    <button
                      type="button"
                      key={icon}
                      tabIndex={focus === icon ? 0 : -1}
                      aria-pressed={value === icon}
                      onClick={() => onChange(icon)}
                    >
                      <StripIconGlyph icon={icon} size={20} />
                      {getStripIconLabel(icon)}
                    </button>
                  ))}
                </div>
              </div>
            );
          })}
          {!sections.length && <p role="status">No matching icons</p>}
        </div>
      </div>
      <div className="label-recent" role="group" aria-label="Recent icons">
        <RecentLabel empty={!recent.length} />
        {recent.map((icon) => (
          <button
            key={icon}
            type="button"
            aria-label={`Recent icon ${getStripIconLabel(icon)}`}
            title={getStripIconLabel(icon)}
            aria-pressed={value === icon}
            onClick={() => onChange(icon)}
          >
            <StripIconGlyph icon={icon} size={16} />
          </button>
        ))}
      </div>
    </>
  );
}
