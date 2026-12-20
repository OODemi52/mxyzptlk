import { useConsoleStore } from "../stores/console-store";

export function useConsole() {
  const activeTab = useConsoleStore((store) => store.activeTab);
  const activeMode = useConsoleStore((store) => store.activeMode);
  const activeHomeTab = useConsoleStore((store) => store.activeHomeTab);
  const setActiveTab = useConsoleStore((store) => store.setActiveTab);
  const toggleMode = useConsoleStore((store) => store.toggleMode);
  const setActiveHomeTab = useConsoleStore((store) => store.setActiveHomeTab);

  return {
    activeTab,
    activeMode,
    activeHomeTab,
    setActiveTab,
    toggleMode,
    setActiveHomeTab,
  };
}
