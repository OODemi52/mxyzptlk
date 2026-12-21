import { menuRef } from "@/components/ui/actions/menu";
import { libraryMenu } from "@/features/actions/utility-menu";
import { recordingMenu } from "@/features/actions/page-menu";
import { FolderOpenIcon, RecordIcon } from "@phosphor-icons/react/dist/ssr";
import { MonitorPicker } from "@/features/audio-devices/components/monitor-picker";
import { BankToggle } from "@/features/fader-bank/fader/components/bank-toggle";
import { useConsoleStore } from "../stores/console-store";

export function QuickActions() {
  const { activeMode, activeTab, activeLibraryTab } = useConsoleStore();
  const actions = [
    {
      label: "Profiles",
      menu: libraryMenu,
      Icon: FolderOpenIcon,
      active: !activeMode && activeTab === "library" && activeLibraryTab === "profiles",
      open: () =>
        useConsoleStore.setState({
          activeTab: "library",
          activeLibraryTab: "profiles",
          activeMode: null,
        }),
    },
    {
      label: "Recorder",
      menu: recordingMenu,
      Icon: RecordIcon,
      active: activeMode === "utility",
      open: () => useConsoleStore.setState({ activeMode: "utility" }),
    },
  ];
  return (
    <nav className="quick-actions" aria-label="Quick actions">
      {actions.map(({ label, Icon, active, open, menu }) => (
        <button
          key={label}
          ref={menuRef(menu)}
          type="button"
          title={"Open " + label}
          aria-label={"Open " + label}
          aria-current={active ? "page" : undefined}
          onClick={open}
        >
          <Icon size={15} weight="bold" />
          <span>{label}</span>
        </button>
      ))}
      <MonitorPicker />
      <BankToggle />
    </nav>
  );
}
