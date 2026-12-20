import { type ReactNode, useState } from "react";

import { AppTooltip } from "@/components/ui/app-tooltip";
import { useEngineStore } from "@/features/engine/stores/engine-store";
import { useMuteGroupsStore } from "@/features/mute-groups/stores/mute-groups-store";
import { MeterReadout } from "@/features/meter/components/meter-readout";
import { clamp01, toDb } from "@/features/meter/utils/utils";
import { stripLights, stripSegments, type StripGroup } from "../../utils/meter";

type FaderMeterProps = {
  group: StripGroup;
  index: number;
  active: boolean;
};

const tones = {
  ok: { fill: "#6ddc7e", glow: "rgba(109,220,126,0.45)", dim: "rgba(109,220,126,0.16)" },
  warn: { fill: "#f0a930", glow: "rgba(240,169,48,0.45)", dim: "rgba(240,169,48,0.16)" },
  clip: { fill: "#ef4444", glow: "rgba(239,68,68,0.55)", dim: "rgba(239,68,68,0.2)" },
  compressor: { fill: "#c2410c", glow: "rgba(194,65,12,0.55)", dim: "rgba(194,65,12,0.2)" },
  muted: { fill: "#6b7280", glow: null, dim: "#374151" },
};

// Share the fixed lamp elements across frames. React only reconciles a changed
// lamp. A fixed gradient supplies the light spill without animating a blur.
const lamps = stripSegments.map(({ label, tone }) => {
  const lamp = (colors: (typeof tones)[keyof typeof tones], lit: boolean) => (
    <div key={label} className="flex h-2.5 items-center justify-center">
      <div
        className="meter-lamp flex-none h-2 w-[18px] rounded-full"
        data-glow={lit && colors.glow ? "" : undefined}
        style={{
          backgroundColor: lit ? colors.fill : colors.dim,
          color: colors.glow ?? undefined,
        }}
      />
    </div>
  );
  return {
    normal: [lamp(tones[tone], false), lamp(tones[tone], true)],
    muted: [lamp(tones.muted, false), lamp(tones.muted, true)],
  };
});

function StripLamps({ group, index, active }: FaderMeterProps) {
  const manual = useEngineStore((s) => s.state?.[group][index]?.muted ?? false);
  const byGroup = useMuteGroupsStore((s) =>
    s.snapshot?.groups.some((g) => g.active && g[group][index]),
  );
  const muted = manual || byGroup;
  const lights = useEngineStore((s) => (active ? stripLights(s.signal, group, index) : 0));
  return (
    <div className="strip-lamps shrink-0 flex flex-col-reverse py-2 px-1 bg-zinc-950/85 rounded-lg shadow-[inset_0_2px_4px_rgba(255,255,255,0.05),inset_0_-6px_12px_rgba(0,0,0,0.7),inset_1px_0_0_rgba(0,0,0,0.45),inset_-1px_0_0_rgba(0,0,0,0.45)] gap-1.5">
      {lamps.map(
        (variants, row) => (muted ? variants.muted : variants.normal)[(lights >> row) & 1],
      )}
    </div>
  );
}

export function FaderMeter({ group, index, active }: FaderMeterProps) {
  const body = (
    <div
      className={`mx-auto flex w-full min-w-0 items-stretch justify-center ${active ? "" : "opacity-60"}`}
    >
      <StripLamps group={group} index={index} active={active} />
      <div className="ml-1 shrink-0 flex flex-col-reverse py-2 max-[1024px]:hidden gap-1.5">
        {stripSegments.map(({ label }) => (
          <div key={label} className="flex h-2.5 items-center">
            <span className="text-right text-[0.50rem] font-semibold leading-none tracking-[0.08em] text-ink-muted">
              {label}
            </span>
          </div>
        ))}
      </div>
    </div>
  );
  return active ? (
    <StripTooltip group={group} index={index}>
      {body}
    </StripTooltip>
  ) : (
    body
  );
}

function StripTooltip({
  group,
  index,
  children,
}: {
  group: StripGroup;
  index: number;
  children: ReactNode;
}) {
  const [isHovered, setIsHovered] = useState(false);

  return (
    <div onPointerEnter={() => setIsHovered(true)} onPointerLeave={() => setIsHovered(false)}>
      <AppTooltip
        content={
          <MeterReadout
            key={group + index}
            rmsDb={() =>
              toDb(clamp01(useEngineStore.getState().signal?.levels[group][index]?.rms ?? 0))
            }
          />
        }
        delay={0}
        closeDelay={80}
        isOpen={isHovered}
      >
        {children}
      </AppTooltip>
    </div>
  );
}
