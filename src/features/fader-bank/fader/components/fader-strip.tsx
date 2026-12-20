import { menuRef } from "@/components/ui/actions/menu";
import { stripMenu } from "@/features/actions/strip-menu";
import { StripMenuButton } from "@/features/actions/strip-menu-button";
import { StripMuteReason } from "@/features/mute-groups/components/strip-mute-reason";
import type { SelectionTarget } from "@/features/selection/stores/selection-store";
import { Card } from "@heroui/react";
import type { ReactNode } from "react";

import { LedButton } from "@/components/ui/button/led-button";
import { cn } from "@/lib/cn";

export const FADER_ACTION_BUTTON_CLASS =
  "h-10 w-10 min-w-0 px-0 text-[0.55rem] font-semibold uppercase tracking-[0.05em]";

export const FADER_INACTIVE_ACTION_BUTTON_CLASS = `${FADER_ACTION_BUTTON_CLASS} bg-white/5 text-ink`;

type FaderSelectionTone = {
  fillColor: string;
  glowColor: string;
};

type FaderStripProps = {
  target: SelectionTarget;
  isDisabled: boolean;
  isSelected: boolean;
  onSelect: () => void;
  selectionTone: FaderSelectionTone;
  topControl: ReactNode;
  meter: ReactNode;
  soloControl: ReactNode;
  label: ReactNode;
  muteControl: ReactNode;
  faderControl: ReactNode;
  footer: ReactNode;
  className?: string;
};

export function FaderStrip({
  target,
  isDisabled,
  isSelected,
  onSelect,
  selectionTone,
  topControl,
  meter,
  soloControl,
  label,
  muteControl,
  faderControl,
  footer,
  className,
}: FaderStripProps) {
  const selectStyle = isSelected
    ? {
        backgroundColor: selectionTone.fillColor,
        color: "#101115",
        boxShadow: `0 0 12px ${selectionTone.glowColor}`,
      }
    : undefined;

  return (
    <Card
      ref={menuRef(() => stripMenu(target))}
      data-strip-kind={target.kind}
      data-strip-index={"index" in target ? target.index : undefined}
      className={cn(
        "fader-strip relative grid h-full min-h-0 w-full min-w-0 max-w-20 grid-rows-[40px_auto_9rem_40px_56px_40px_minmax(0,1fr)_24px] justify-items-center gap-2 overflow-visible rounded-[18px] border-2 border-zinc-900 bg-linear-to-br from-zinc-900 to-zinc-950 px-1 py-3 shadow-none",
        className,
      )}
      data-source-inactive={isDisabled}
    >
      <LedButton
        physical
        isToggle
        isLatched={isSelected}
        size="sm"
        className={
          isSelected
            ? `${FADER_ACTION_BUTTON_CLASS} text-black`
            : FADER_INACTIVE_ACTION_BUTTON_CLASS
        }
        onPress={onSelect}
        style={selectStyle}
      >
        Select
      </LedButton>
      <div className="flex items-center self-stretch justify-center">{topControl}</div>
      <div className="flex min-w-0 items-center self-stretch justify-center overflow-visible">
        {meter}
      </div>
      <div className="flex items-center self-stretch justify-center">{soloControl}</div>
      <div className="flex items-center self-stretch justify-center">
        <StripMenuButton target={target}>{label}</StripMenuButton>
      </div>
      <div className="flex items-center self-stretch justify-center">{muteControl}</div>
      <div className="flex min-h-0 self-stretch items-stretch justify-center">{faderControl}</div>
      <div className="strip-footer">
        {footer}
        {target.kind !== "master" && <StripMuteReason target={target} />}
      </div>
    </Card>
  );
}
