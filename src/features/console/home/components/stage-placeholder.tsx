export function StagePlaceholder({
  label,
  className = "",
}: {
  label: string;
  className?: string;
}) {
  return (
    <div
      className={`flex min-h-20 items-center justify-center bg-zinc-700 px-4 text-sm font-semibold uppercase tracking-[0.14em] text-ink ${className}`}
    >
      {label}
    </div>
  );
}
