import { CaretDownIcon, HeadphonesIcon } from "@phosphor-icons/react/dist/ssr";
import { menuRef, openMenu } from "@/components/ui/actions/menu";
import { useMonitorPicker } from "./use-monitor-picker";

export function MonitorPicker() {
  const { label, build, current, running } = useMonitorPicker();
  return (
    <button
      type="button"
      className="monitor-picker"
      ref={menuRef(build)}
      data-keep-bank
      data-connected={current ? (running ? "running" : "waiting") : undefined}
      title={"Choose Monitor · " + label}
      aria-label={"Choose monitor output · " + label}
      aria-haspopup="menu"
      onClick={(event) => openMenu(build(), event.currentTarget)}
    >
      <HeadphonesIcon size={15} weight="bold" />
      <span className="truncate">{label}</span>
      <CaretDownIcon size={11} weight="bold" />
    </button>
  );
}
