import { menuRef } from "@/components/ui/actions/menu";
import { sendMenu } from "@/features/actions/send-menu";
import type { ReactNode } from "react";

import { LedButton } from "@/components/ui/button/led-button";

type FaderActionButtonProps = {
  label: ReactNode;
  send?: { channel: number; bus: number };
  isActive: boolean;
  className: string;
  inactiveClassName: string;
  isDisabled: boolean;
  onPress: () => void;
  activeFillColor: string;
  activeGlowColor: string;
};

export function FaderActionButton({
  label,
  send,
  isActive,
  className,
  inactiveClassName,
  isDisabled,
  onPress,
  activeFillColor,
  activeGlowColor,
}: FaderActionButtonProps) {
  const activeStyle = isActive
    ? {
        backgroundColor: activeFillColor,
        color: "#101115",
        boxShadow: `0 0 12px ${activeGlowColor}`,
      }
    : undefined;

  return (
    <LedButton
      ref={send ? menuRef(() => sendMenu(send.channel, send.bus)) : undefined}
      aria-label={
        send
          ? "Mute send from channel " + (send.channel + 1) + " to bus " + (send.bus + 1)
          : undefined
      }
      physical
      isToggle
      isLatched={isActive}
      size="sm"
      className={isActive ? `${className} text-white` : inactiveClassName}
      style={activeStyle}
      isDisabled={isDisabled}
      onPress={onPress}
    >
      {send ? (
        <span className="text-center leading-tight">
          Send
          <br />
          Mute
        </span>
      ) : (
        label
      )}
    </LedButton>
  );
}
