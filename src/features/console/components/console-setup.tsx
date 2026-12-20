import { Tabs } from "@heroui/react";

import { InputDeviceSelect } from "@/features/audio-devices/components/input-device-select";
import { OutputDeviceSelect } from "@/features/audio-devices/components/output-device-select";
import { MonitorOutputControls } from "@/features/audio-devices/components/monitor-output-controls";
import { AudioPathStatus } from "@/features/audio-devices/components/audio-path-status";
import { LabelSetupPanel } from "@/features/console/setup/components/label-setup-panel";
import { Diagnostics } from "../setup/components/diagnostics";
import { type ConsoleSetupTab, useConsoleStore } from "../stores/console-store";
import "../setup/devices.css";

export function ConsoleSetup() {
  const activeTab = useConsoleStore((store) => store.activeSetupTab);
  const setActiveTab = useConsoleStore((store) => store.setActiveSetupTab);
  return (
    <div className="screen-tabs">
      <Tabs
        aria-label="Setup tabs"
        selectedKey={activeTab}
        onSelectionChange={(key) => setActiveTab(key as ConsoleSetupTab)}
        className="flex h-full min-h-0 flex-col"
      >
        <Tabs.ListContainer className="shrink-0">
          <Tabs.List className="screen-tab-list">
            {[
              ["input", "Input"],
              ["output", "Output"],
              ["engine", "Diagnostics"],
              ["labels", "Labels"],
            ].map(([id, label]) => (
              <Tabs.Tab key={id} id={id} className="screen-tab">
                {label}
              </Tabs.Tab>
            ))}
          </Tabs.List>
        </Tabs.ListContainer>
        <Tabs.Panel id="input" className="min-h-0 flex-1 overflow-hidden pt-2">
          <div className="flex h-full min-h-0 flex-col gap-2 overflow-auto">
            <InputDeviceSelect />
            <AudioPathStatus path="input" />
          </div>
        </Tabs.Panel>
        <Tabs.Panel id="output" className="min-h-0 flex-1 overflow-hidden pt-2">
          <div className="flex h-full min-h-0 flex-col gap-2 overflow-auto">
            <OutputDeviceSelect />
            <AudioPathStatus path="program" />
            <MonitorOutputControls />
            <AudioPathStatus path="monitor" />
          </div>
        </Tabs.Panel>
        <Tabs.Panel id="engine" className="min-h-0 flex-1 overflow-hidden pt-2">
          <Diagnostics />
        </Tabs.Panel>
        <Tabs.Panel id="labels" className="min-h-0 flex-1 overflow-hidden pt-2">
          <div className="h-full min-h-0 overflow-hidden">
            <LabelSetupPanel />
          </div>
        </Tabs.Panel>
      </Tabs>
    </div>
  );
}
