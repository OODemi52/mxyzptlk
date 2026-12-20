import type { EqBandType } from "@/features/engine/types";

export const BAND_TYPES: { label: string; value: EqBandType }[] = [
  { label: "HPF", value: "HighPass" },
  { label: "LPF", value: "LowPass" },
  { label: "Low Shelf", value: "LowShelf" },
  { label: "Notch", value: "Notch" },
  { label: "Peak", value: "Peak" },
  { label: "Band Pass", value: "BandPass" },
  { label: "High Shelf", value: "HighShelf" },
];

export const MID_BAND_TYPES = [
  "LowShelf",
  "Notch",
  "Peak",
  "BandPass",
  "HighShelf",
].map((value) => BAND_TYPES.find((option) => option.value === value)!);

export const bandIcon = (type: EqBandType) => {
  const stroke = "currentColor";
  switch (type) {
    case "LowShelf":
      return (
        <svg viewBox="0 0 24 12" className="h-4 w-4">
          <path
            d="M1 9 L10 9 C12 9 12 3 14 3 L23 3"
            stroke={stroke}
            strokeWidth="1.6"
            fill="none"
            strokeLinecap="round"
          />
        </svg>
      );
    case "HighShelf":
      return (
        <svg viewBox="0 0 24 12" className="h-4 w-4">
          <path
            d="M1 3 L10 3 C12 3 12 9 14 9 L23 9"
            stroke={stroke}
            strokeWidth="1.6"
            fill="none"
            strokeLinecap="round"
          />
        </svg>
      );
    case "Notch":
      return (
        <svg viewBox="0 0 24 12" className="h-4 w-4">
          <path
            d="M1 6 C7 6 7 11 12 11 C17 11 17 6 23 6"
            stroke={stroke}
            strokeWidth="1.6"
            fill="none"
            strokeLinecap="round"
          />
        </svg>
      );
    case "BandPass":
      return (
        <svg viewBox="0 0 24 12" className="h-4 w-4">
          <path
            d="M1 10 C7 10 7 2 12 2 C17 2 17 10 23 10"
            stroke={stroke}
            strokeWidth="1.6"
            fill="none"
            strokeLinecap="round"
          />
        </svg>
      );
    case "LowPass":
      return (
        <svg viewBox="0 0 24 12" className="h-4 w-4">
          <path
            d="M1 3 L12 3 C16 3 18 6 23 9"
            stroke={stroke}
            strokeWidth="1.6"
            fill="none"
            strokeLinecap="round"
          />
        </svg>
      );
    case "HighPass":
      return (
        <svg viewBox="0 0 24 12" className="h-4 w-4">
          <path
            d="M1 9 C6 6 8 3 12 3 L23 3"
            stroke={stroke}
            strokeWidth="1.6"
            fill="none"
            strokeLinecap="round"
          />
        </svg>
      );
    case "Peak":
    default:
      return (
        <svg viewBox="0 0 24 12" className="h-4 w-4">
          <path
            d="M1 9 C7 9 7 2 12 2 C17 2 17 9 23 9"
            stroke={stroke}
            strokeWidth="1.6"
            fill="none"
            strokeLinecap="round"
          />
        </svg>
      );
  }
};
