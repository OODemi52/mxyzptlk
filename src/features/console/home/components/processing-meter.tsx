import { MasterMeter } from "@/features/master/components/master-meter";
import { useProcessingMeter } from "../hooks/use-processing-meter";
import type { ProcessingTarget } from "../processing-target";
import { cn } from "@/lib/cn";

export function ProcessingMeter({ target }: { target: ProcessingTarget }) {
  const meter = useProcessingMeter(target);
  const isInactive = target === null || !meter.active;

  return (
    <div className="flex h-full min-h-0 flex-col">
      <div className={cn("min-h-0 flex-1", isInactive ? "opacity-60" : "")}>
        <MasterMeter
          peak={meter.peak}
          rms={meter.rms}
          muted={meter.muted}
          className="h-full"
          ledCount={30}
          density="compact"
          gap={1}
          padding={2}
          ledRadius={0}
          showTooltip={!isInactive}
        />
      </div>
    </div>
  );
}
