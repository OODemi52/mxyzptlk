import {
  FadersIcon,
  FolderOpenIcon,
  RecordIcon,
  HeadphonesIcon,
} from "@phosphor-icons/react/dist/ssr";
import { useConsoleStore } from "../stores/console-store";

export function QuickActions() {
  const { activeMode, activeTab, activeSetupTab, activeHomeTab, activeLibraryTab } =
    useConsoleStore();
  const actions = [
    {
      label: "Mix",
      Icon: FadersIcon,
      active: !activeMode && activeTab === "home" && activeHomeTab === "home",
      open: () =>
        useConsoleStore.setState({ activeTab: "home", activeHomeTab: "home", activeMode: null }),
    },
    {
      label: "Profiles",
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
      Icon: RecordIcon,
      active: activeMode === "utility",
      open: () => useConsoleStore.setState({ activeMode: "utility" }),
    },
    {
      label: "Outputs",
      Icon: HeadphonesIcon,
      active: !activeMode && activeTab === "setup" && activeSetupTab === "output",
      open: () =>
        useConsoleStore.setState({
          activeTab: "setup",
          activeSetupTab: "output",
          activeMode: null,
        }),
    },
  ];
  return (
    <nav className="quick-actions" aria-label="Quick actions">
      {actions.map(({ label, Icon, active, open }) => (
        <button
          key={label}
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
    </nav>
  );
}
