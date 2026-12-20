import { ListBox, Select } from "@heroui/react";
import type { ReactNode } from "react";

export type AppSelectOption = {
  id: string;
  label: ReactNode;
  textValue: string;
  isDisabled?: boolean;
};

type AppSelectProps = {
  ariaLabel: string;
  value: string | null;
  options: AppSelectOption[];
  placeholder: string;
  onChange: (value: string | null) => void;
  isDisabled?: boolean;
  compact?: boolean;
  className?: string;
};

export function AppSelect({
  ariaLabel,
  value,
  options,
  placeholder,
  onChange,
  isDisabled = false,
  compact = false,
  className,
}: AppSelectProps) {
  return (
    <Select
      aria-label={ariaLabel}
      value={value}
      placeholder={placeholder}
      isDisabled={isDisabled}
      onChange={(next) => onChange(next === null ? null : String(next))}
      className={className}
    >
      <Select.Trigger
        className={
          compact
            ? "h-7 min-h-0 min-w-36 rounded-md border border-zinc-800 bg-zinc-950/70 px-2 text-left shadow-none outline-none data-[focus-visible]:ring-2 data-[focus-visible]:ring-amber-300/70"
            : "h-10 min-h-0 w-full rounded-md border border-zinc-800 bg-zinc-950 px-3 text-left shadow-none outline-none data-[focus-visible]:ring-2 data-[focus-visible]:ring-amber-300/70"
        }
      >
        <Select.Value className="min-w-0 flex-1 truncate text-sm text-ink" />
        <Select.Indicator className="ml-2 size-4 shrink-0 text-ink-muted" />
      </Select.Trigger>
      <Select.Popover className="z-50 min-w-(--trigger-width) rounded-lg border border-zinc-800/90 bg-panel p-1 text-ink shadow-soft">
        <ListBox className="grid max-h-72 gap-1 overflow-auto outline-none">
          {options.map((option) => (
            <ListBox.Item
              key={option.id}
              id={option.id}
              textValue={option.textValue}
              isDisabled={option.isDisabled}
              className="flex min-h-8 cursor-default items-center justify-between rounded-md px-2 text-sm text-ink outline-none data-[disabled]:opacity-45 data-[focused]:bg-white/8 data-[hovered]:bg-white/5 data-[selected]:bg-amber-400/12"
            >
              <span className="min-w-0 flex-1 truncate">{option.label}</span>
              <ListBox.ItemIndicator className="ml-3 size-4 shrink-0 text-amber-300" />
            </ListBox.Item>
          ))}
        </ListBox>
      </Select.Popover>
    </Select>
  );
}
