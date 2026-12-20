import { Tabs } from "@heroui/react";

import { EqPage } from "@/features/console/components/eq/eq-page";
import { ConfigPage } from "@/features/console/home/components/config-page";
import { ProcessorPage } from "../home/components/processor-page";
import { HomePage } from "@/features/console/home/components/home-page";
import { MainPage } from "@/features/console/home/components/main-page";
import { SendsPage } from "../home/components/sends-page";
import { useConsole } from "@/features/console/hooks/use-console";
import { useEngineStore } from "@/features/engine/stores/engine-store";
import { useSelectionStore } from "@/features/selection/stores/selection-store";
import { getSupportedHomeTab, isHomeTabSupported } from "../home/navigation";
import type { ConsoleHomeTab } from "../stores/console-store";

export function ConsoleHome() {
  const ready = useEngineStore((store) => store.state !== null);
  const { activeHomeTab, setActiveHomeTab } = useConsole();
  const selectedTarget = useSelectionStore((store) => store.selectedTarget);
  return (
    <div className="screen-tabs">
      {ready ? (
        <Tabs
          aria-label="Console home pages"
          selectedKey={getSupportedHomeTab(activeHomeTab, selectedTarget.kind)}
          onSelectionChange={(key) => setActiveHomeTab(key as typeof activeHomeTab)}
          className="flex h-full min-h-0 flex-col"
        >
          <Tabs.ListContainer className="shrink-0">
            <Tabs.List className="screen-tab-list">
              {[
                ["home", "HOME"],
                ["config", "CONFIG"],
                ["gate", "GATE"],
                ["dynamics", "DYNAMICS"],
                ["eq", "EQ"],
                ["sends", "SENDS"],
                ["main", "MAIN"],
              ].map(([id, label]) => (
                <Tabs.Tab
                  key={id}
                  id={id}
                  isDisabled={!isHomeTabSupported(id as ConsoleHomeTab, selectedTarget.kind)}
                  className="screen-tab"
                >
                  {label}
                </Tabs.Tab>
              ))}
            </Tabs.List>
          </Tabs.ListContainer>
          <Tabs.Panel id="home" className="min-h-0 flex-1 overflow-hidden pt-2">
            <HomePage />
          </Tabs.Panel>
          <Tabs.Panel id="config" className="min-h-0 flex-1 overflow-hidden pt-2">
            <ConfigPage />
          </Tabs.Panel>
          <Tabs.Panel id="gate" className="min-h-0 flex-1 overflow-hidden pt-2">
            <ProcessorPage gate />
          </Tabs.Panel>
          <Tabs.Panel id="dynamics" className="min-h-0 flex-1 overflow-hidden pt-2">
            <ProcessorPage />
          </Tabs.Panel>
          <Tabs.Panel id="eq" className="min-h-0 flex-1 overflow-hidden pt-2">
            <EqPage />
          </Tabs.Panel>
          <Tabs.Panel id="sends" className="min-h-0 flex-1 overflow-hidden pt-2">
            <SendsPage />
          </Tabs.Panel>
          <Tabs.Panel id="main" className="min-h-0 flex-1 overflow-hidden pt-2">
            <MainPage />
          </Tabs.Panel>
        </Tabs>
      ) : (
        <div className="flex flex-1 items-center justify-center text-[0.75rem] text-ink-muted">
          Waiting for mixer state…
        </div>
      )}
    </div>
  );
}
