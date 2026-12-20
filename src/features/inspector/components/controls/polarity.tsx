import { LedButton } from "@/components/ui/button/led-button";
import { useEngineStore } from "@/features/engine/stores/engine-store";

export function Polarity({ index }: { index: number }) {
  const inverted = useEngineStore(
    (store) => store.state?.channels[index]?.polarity_inverted ?? false,
  );
  const setChannelPolarityInverted = useEngineStore((store) => store.setChannelPolarityInverted);

  return (
    <LedButton
      data-help="invert"
      isToggle
      isLit={inverted}
      led="blue"
      size="sm"
      className="h-7 w-full px-0 text-[0.55rem] font-semibold uppercase tracking-[0.18em]"
      aria-label="Polarity invert toggle"
      onPress={() => setChannelPolarityInverted(index, !inverted)}
    >
      Ø Invert
    </LedButton>
  );
}
