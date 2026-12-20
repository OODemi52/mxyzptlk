export function IndicatorBadge({
  label,
  active,
  icon,
}: {
  label: string;
  active: boolean;
  icon: React.ReactNode;
}) {
  return (
    <div
      className={`flex h-4 flex-row items-center justify-center gap-1 rounded-sm text-[0.5rem] font-semibold uppercase tracking-[0.14em] ${
        active ? "bg-zinc-600 text-zinc-100" : "bg-zinc-800/85 text-zinc-400"
      }`}
    >
      {icon}
      <span>{label}</span>
    </div>
  );
}
