import type { ReactNode } from "react";

import { LedButton } from "@/components/ui/button/led-button";

type FaderActionButtonProps = {
  label: ReactNode;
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
        boxShadow: `0 0 12px ${activeGlowColor}`,
      }
    : undefined;

  return (
    <LedButton
      physical
      isToggle
      isLatched={isActive}
      size="sm"
      className={isActive ? `${className} text-white` : inactiveClassName}
      style={activeStyle}
      isDisabled={isDisabled}
      onPress={onPress}
    >
      {label}
    </LedButton>
  );
}
