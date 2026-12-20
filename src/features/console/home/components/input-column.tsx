import {
  FunnelSimpleIcon,
  LinkSimpleIcon,
  WaveformSlashIcon,
} from "@phosphor-icons/react/dist/ssr";

import { IndicatorBadge } from "@/features/console/home/components/indicator-badge";
import { InputMeter } from "@/features/console/home/components/input-meter";
import { useLinkingStore } from "@/features/linking/stores/linking-store";

export function InputColumn({
  channelIndex,
  channelLabel,
  invertActive,
  lowCutActive,
}: {
  channelIndex: number | null;
  channelLabel: string;
  invertActive: boolean;
  lowCutActive: boolean;
}) {
  const linked = useLinkingStore((store) => channelIndex !== null && (store.snapshot?.channels[channelIndex] ?? false));
  return (
    <div className="flex flex-col gap-2 p-2">
      <div className="bg-zinc-700 text-center text-[0.65rem] font-semibold uppercase tracking-[0.2em] text-ink">
        Pre Fdr
      </div>
      <div className="flex flex-1 gap-2">
        <InputMeter channelIndex={channelIndex} />
        <div className="flex w-12 flex-col gap-2">
          <IndicatorBadge
            label="Inv"
            active={invertActive}
            icon={<WaveformSlashIcon size={12} weight="bold" />}
          />
          <IndicatorBadge
            label="LC"
            active={lowCutActive}
            icon={<FunnelSimpleIcon size={12} weight="bold" />}
          />
          <IndicatorBadge
            label="Link"
            active={linked}
            icon={<LinkSimpleIcon size={12} weight="bold" />}
          />
        </div>
      </div>
      <div className="text-center text-[0.55rem] font-semibold uppercase tracking-[0.2em] text-ink-muted">
        {channelLabel}
      </div>
    </div>
  );
}
