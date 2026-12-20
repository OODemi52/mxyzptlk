import { LedButton } from "@/components/ui/button/led-button";

export const BANK_SIZE = 8;

export function BankKeys({
  count,
  bank,
  onChange,
}: {
  count: number;
  bank: number;
  onChange: (index: number) => void;
}) {
  return (
    <div className="flex gap-1" role="group" aria-label="Banks">
      {Array.from({ length: Math.ceil(count / BANK_SIZE) }, (_, index) => (
        <LedButton
          key={index}
          isToggle
          isLit={bank === index}
          led="amber"
          size="sm"
          className="h-7 px-2"
          onPress={() => onChange(index)}
        >
          {index * BANK_SIZE + 1}–{Math.min((index + 1) * BANK_SIZE, count)}
        </LedButton>
      ))}
    </div>
  );
}
