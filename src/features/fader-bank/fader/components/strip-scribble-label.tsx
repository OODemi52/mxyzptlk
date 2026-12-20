import { StripIconGlyph } from "@/features/routing/strip-icons";
import { getStripColorTokens } from "@/features/routing/strip-colors";
import type { StripColor, StripIcon } from "@/features/routing/types";

const TWO_LINE_CLAMP_STYLE = {
  display: "-webkit-box",
  WebkitLineClamp: 2,
  WebkitBoxOrient: "vertical" as const,
  overflow: "hidden",
};

export function StripScribbleLabel({
  name,
  color,
  icon,
  isDisabled,
  pairLabel,
}: {
  name: string;
  color: StripColor;
  icon?: StripIcon;
  isDisabled?: boolean;
  pairLabel?: string | null;
}) {
  const tokens = getStripColorTokens(color);

  return (
    <div
      className={[
        "strip-scribble relative h-14 w-15 overflow-hidden rounded-md border bg-zinc-950/5 px-1 py-1 text-white transition-opacity",
        isDisabled ? "opacity-50" : "opacity-100",
      ].join(" ")}
      style={{
        borderColor: tokens.border,
        backgroundImage: `linear-gradient(160deg, ${tokens.tint}, rgba(10,10,14,0.92))`,
        boxShadow: isDisabled ? "none" : `0 0 10px ${tokens.glow}`,
      }}
    >
      <div className="relative flex h-full flex-col justify-between">
        <span
          className="text-left text-[0.55rem] font-semibold leading-[0.69rem] tracking-normal text-white normal-case [overflow-wrap:anywhere]"
          style={TWO_LINE_CLAMP_STYLE}
          title={name}
        >
          {name}
        </span>
        {icon && icon !== "None" ? (
          <span
            className="pointer-events-none absolute bottom-0.5 right-0.5 text-white/70"
            style={{
              color: tokens.accent,
              filter: isDisabled ? "none" : `drop-shadow(0 0 6px ${tokens.glow})`,
            }}
          >
            <StripIconGlyph icon={icon} size={17} className="size-[1.08rem]" />
          </span>
        ) : null}
        {pairLabel ? (
          <span className="absolute bottom-0.5 left-0 text-[0.45rem] font-semibold tracking-[0.05em] text-white/70">
            {pairLabel}
          </span>
        ) : (
          <span />
        )}
      </div>
    </div>
  );
}
