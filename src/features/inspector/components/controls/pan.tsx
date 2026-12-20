import { StripPan } from "@/features/routing/components/strip-pan";

export function Pan({ index }: { index: number }) {
  return <StripPan target={{ kind: "channel", index }} />;
}
