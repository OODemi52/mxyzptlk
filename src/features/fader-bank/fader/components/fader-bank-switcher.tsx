import { LedButton } from "@/components/ui/button/led-button";

type FaderBankSwitcherProps = {
  bankCount: number;
  currentBank: number;
  bankSize: number;
  totalItems: number;
  onSelect: (bankIndex: number) => void;
  label?: string;
  prefix?: string;
  rangeLabel?: string;
  led?: "green" | "cyan" | "blue";
  isActive?: boolean;
  isDisabled?: boolean;
};

export function FaderBankSwitcher({
  bankCount,
  currentBank,
  bankSize,
  totalItems,
  onSelect,
  label = "Inputs",
  prefix = "CH",
  rangeLabel = "Channels",
  led = "green",
  isActive = true,
  isDisabled = false,
}: FaderBankSwitcherProps) {
  const banks = Array.from({ length: bankCount }, (_, index) => index);

  return (
    <div className="flex shrink-0 flex-col items-center gap-3">
      <span className="text-[0.65rem] uppercase tracking-[0.18em] text-ink-muted">{label}</span>
      <div className="flex flex-col gap-2">
        {banks.map((bankIndex) => {
          const start = bankIndex * bankSize + 1;
          const end = Math.min(totalItems, start + bankSize - 1);
          const rangeText =
            totalItems > 0 ? `${rangeLabel} ${start}-${end}` : `No ${rangeLabel.toLowerCase()}`;
          const displayStart = totalItems > 0 ? start : 0;
          const displayEnd = totalItems > 0 ? end : 0;

          return (
            <LedButton
              key={`bank-${bankIndex}`}
              physical
              isToggle
              size="sm"
              className="h-10 w-10 min-w-0"
              isDisabled={totalItems === 0 || isDisabled}
              isLit={isActive && bankIndex === currentBank}
              led={led}
              aria-label={rangeText}
              title={rangeText}
              onPress={() => onSelect(bankIndex)}
            >
              <div className="flex flex-col p-1 text-center text-[0.55rem] font-semibold uppercase tracking-[0.04em]">
                <p>{prefix}</p>
                <p>
                  {displayStart}-{displayEnd}
                </p>
              </div>
            </LedButton>
          );
        })}
      </div>
    </div>
  );
}
