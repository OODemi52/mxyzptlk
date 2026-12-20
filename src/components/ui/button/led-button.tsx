import { Button, type ButtonProps } from "@heroui/react";
import type { CSSProperties, ReactNode } from "react";
import { cn } from "@/lib/cn";

type LedColor =
  | "green"
  | "red"
  | "amber"
  | "blue"
  | "white"
  | "gray"
  | "purple"
  | "cyan"
  | "magenta"
  | "pink";

type LedButtonProps = Omit<ButtonProps, "children" | "className" | "style" | "variant"> & {
  isLit?: boolean;
  led?: LedColor;
  physical?: boolean;
  isLatched?: boolean;
  isToggle?: boolean;
  className?: string;
  children?: ReactNode;
  style?: CSSProperties;
  title?: string;
};

const idleStyle = "bg-[#1f1f1f] border border-[#3f3f46] text-zinc-400 shadow-inner";

const ledStyles: Record<LedColor, string> = {
  green: "bg-[#6ddc7e] text-black shadow-[0_0_12px_rgba(109,220,126,0.5)]",
  amber: "bg-[#f0a930] text-black shadow-[0_0_12px_rgba(240,169,48,0.5)]",
  red: "bg-[#ef4444] text-white shadow-[0_0_12px_rgba(239,68,68,0.55)]",
  blue: "bg-[#3b82f6] text-white shadow-[0_0_12px_rgba(59,130,246,0.5)]",
  white: "bg-[#e5e5e5] text-black shadow-[0_0_10px_rgba(255,255,255,0.6)]",
  gray: "bg-[#3f3f46] text-zinc-300",
  purple: "bg-[#a78bfa] text-black shadow-[0_0_12px_rgba(167,139,250,0.5)]",
  cyan: "bg-[#22d3ee] text-black shadow-[0_0_12px_rgba(34,211,238,0.5)]",
  magenta: "bg-[#ec4899] text-white shadow-[0_0_12px_rgba(236,72,153,0.5)]",
  pink: "bg-[#f472b6] text-black shadow-[0_0_12px_rgba(244,114,182,0.5)]",
};

const physicalFrontLitStyles: Record<LedColor, string> = {
  green: "bg-[#6ddc7e] text-black shadow-[0_0_10px_rgba(109,220,126,0.45)]",
  amber: "bg-[#f0a930] text-black shadow-[0_0_10px_rgba(240,169,48,0.45)]",
  red: "bg-[#ef4444] text-white shadow-[0_0_10px_rgba(239,68,68,0.5)]",
  blue: "bg-[#3b82f6] text-white shadow-[0_0_10px_rgba(59,130,246,0.45)]",
  white: "bg-[#e5e5e5] text-black shadow-[0_0_8px_rgba(255,255,255,0.45)]",
  gray: "bg-[#4a4a4f] text-zinc-100",
  purple: "bg-[#a78bfa] text-black shadow-[0_0_10px_rgba(167,139,250,0.45)]",
  cyan: "bg-[#22d3ee] text-black shadow-[0_0_10px_rgba(34,211,238,0.45)]",
  magenta: "bg-[#ec4899] text-white shadow-[0_0_10px_rgba(236,72,153,0.45)]",
  pink: "bg-[#f472b6] text-black shadow-[0_0_10px_rgba(244,114,182,0.45)]",
};

export function LedButton({
  isLit = false,
  led = "gray",
  physical = false,
  isLatched,
  isToggle = false,
  className = "",
  children,
  ...buttonProps
}: LedButtonProps) {
  const { style: buttonStyle, title, ...restButtonProps } = buttonProps;
  const ledClass = isLit ? ledStyles[led] : idleStyle;
  const isPressedVisual = isLatched ?? isLit;

  if (!physical) {
    return (
      <Button
        {...restButtonProps}
        variant="ghost"
        aria-description={title}
        aria-pressed={isToggle ? isPressedVisual : restButtonProps["aria-pressed"]}
        data-led={led}
        data-lit={isLit}
        style={buttonStyle}
        className={`screen-button mixer-control-button ${ledClass} ${className}`}
      >
        {children}
      </Button>
    );
  }

  const frontClass = isLit ? physicalFrontLitStyles[led] : "bg-[#2a2a2d] text-white";

  return (
    <Button
      {...restButtonProps}
      variant="ghost"
      aria-description={title}
      aria-pressed={isToggle ? isPressedVisual : restButtonProps["aria-pressed"]}
      className={cn(
        "mixer-control-button hardware-key group relative isolate overflow-visible rounded-xl border-0 bg-transparent p-0 outline-offset-4 transition-[filter] duration-200 focus:outline-none focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-white/45",
        !restButtonProps.isDisabled && "hover:brightness-110",
        className,
      )}
    >
      <span
        aria-hidden="true"
        className={cn(
          "pointer-events-none absolute inset-0 rounded-xl bg-black/25 transition-transform duration-200 ease-[cubic-bezier(0.3,0.7,0.4,1)]",
          isPressedVisual
            ? "translate-y-px"
            : "translate-y-px group-active:translate-y-px group-active:duration-75",
        )}
      />
      <span
        aria-hidden="true"
        className="pointer-events-none absolute inset-0 rounded-xl bg-linear-to-l from-zinc-800/25 via-zinc-800/65 to-zinc-800/25"
      />
      <span
        className={cn(
          "relative flex h-full w-full items-center justify-center rounded-xl transition-transform duration-200 ease-[cubic-bezier(0.3,0.7,0.4,1)]",
          isPressedVisual
            ? "-translate-y-0.5"
            : "-translate-y-1 group-active:-translate-y-0.5 group-active:duration-75",
          frontClass,
        )}
        style={buttonStyle}
      >
        {children}
      </span>
    </Button>
  );
}
