import { Tooltip } from "@heroui/react";
import type { ComponentProps, ReactNode } from "react";

type AppTooltipProps = {
  children: ReactNode;
  content: ReactNode;
  delay?: number;
  closeDelay?: number;
  isOpen?: boolean;
  placement?: ComponentProps<typeof Tooltip.Content>["placement"];
  triggerClassName?: string;
};

export function AppTooltip({
  children,
  content,
  delay,
  closeDelay,
  isOpen,
  placement,
  triggerClassName,
}: AppTooltipProps) {
  return (
    <Tooltip
      delay={delay}
      closeDelay={closeDelay}
      isOpen={isOpen}
    >
      <Tooltip.Trigger className={triggerClassName}>{children}</Tooltip.Trigger>
      <Tooltip.Content placement={placement}>{content}</Tooltip.Content>
    </Tooltip>
  );
}
