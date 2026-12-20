import { useEngineStore } from "@/features/engine/stores/engine-store";
import { useChannelSourceActive } from "@/features/routing/hooks/use-channel-source-active";

export type InputMeterState = {
  active: boolean;
  muted: boolean;
  peak: number;
  rms: number;
};

const areInputMeterStatesEqual = (
  a: InputMeterState | null | undefined,
  b: InputMeterState | null | undefined,
) =>
  (a?.active ?? false) === (b?.active ?? false) &&
  (a?.muted ?? false) === (b?.muted ?? false) &&
  (a?.peak ?? 0) === (b?.peak ?? 0) &&
  (a?.rms ?? 0) === (b?.rms ?? 0);

export function useInputMeterState(channelIndex: number | null) {
  const active = useChannelSourceActive(channelIndex);
  return useEngineStore((store) => {
    if (channelIndex === null) {
      return {
        active: false,
        muted: false,
        peak: 0,
        rms: 0,
      };
    }

    const reading = active ? store.signal?.levels.channels[channelIndex] : null;

    return {
      active,
      muted: store.state?.channels[channelIndex]?.muted ?? false,
      peak: reading?.peak ?? 0,
      rms: reading?.rms ?? 0,
    };
  }, areInputMeterStatesEqual);
}
