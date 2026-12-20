import { Tabs } from "@heroui/react";
import { useEngineStore } from "@/features/engine/stores/engine-store";
import { Analyzer } from "../meters/analyzer";
import { EffectMeters } from "../meters/effect-meters";
import { MeterGrid } from "../meters/meter-grid";
import { OutputMeters } from "../meters/output-meters";
import { useConsoleStore, type ConsoleMeterTab } from "../stores/console-store";
import "../meters/meters.css";

const tabs = [
  ["channels", "Channels"],
  ["buses", "Buses"],
  ["fx", "FX"],
  ["io", "I/O"],
  ["rta", "RTA"],
] as const;

function StripMeters({ buses = false }: { buses?: boolean }) {
  const kind = buses ? "bus" : "channel";
  const count = useEngineStore((s) => s.state?.[buses ? "buses" : "channels"].length ?? 0);
  if (!count) return <p className="text-xs text-ink-muted">Waiting for mixer state…</p>;
  return (
    <div className="meter-page">
      <MeterGrid
        kind={kind}
        tap="level"
        label={buses ? "Post-fader buses" : "Pre-fader channels"}
        count={count}
      />
      <MeterGrid kind={kind} tap="expander" label="Gate reduction" count={count} />
      <MeterGrid kind={kind} tap="compressor" label="Compressor reduction" count={count} />
    </div>
  );
}

function InputOutputMeters() {
  const count = useEngineStore((s) => s.state?.channels.length ?? 0);
  if (!count) return <p className="text-xs text-ink-muted">Waiting for mixer state…</p>;
  return (
    <div className="meter-page meter-io">
      <MeterGrid kind="input" tap="level" label="Inputs · before patch" count={count} />
      <MeterGrid kind="channel" tap="post" label="Post-fader channels" count={count} />
      <OutputMeters />
    </div>
  );
}

export function ConsoleMeters() {
  const active = useConsoleStore((s) => s.activeMeterTab);
  const setActive = useConsoleStore((s) => s.setActiveMeterTab);
  return (
    <div className="screen-tabs">
      <Tabs
        aria-label="Meter pages"
        selectedKey={active}
        onSelectionChange={(key) => setActive(key as ConsoleMeterTab)}
        className="flex h-full min-h-0 flex-col"
      >
        <Tabs.ListContainer className="shrink-0">
          <Tabs.List className="screen-tab-list">
            {tabs.map(([id, label]) => (
              <Tabs.Tab key={id} id={id} className="screen-tab">
                {label}
              </Tabs.Tab>
            ))}
          </Tabs.List>
        </Tabs.ListContainer>
        <Tabs.Panel id="channels" className="min-h-0 flex-1 overflow-hidden">
          <StripMeters />
        </Tabs.Panel>
        <Tabs.Panel id="buses" className="min-h-0 flex-1 overflow-hidden">
          <StripMeters buses />
        </Tabs.Panel>
        <Tabs.Panel id="fx" className="min-h-0 flex-1 overflow-hidden">
          <EffectMeters />
        </Tabs.Panel>
        <Tabs.Panel id="io" className="min-h-0 flex-1 overflow-hidden">
          <InputOutputMeters />
        </Tabs.Panel>
        <Tabs.Panel id="rta" className="min-h-0 flex-1 overflow-hidden">
          <Analyzer />
        </Tabs.Panel>
      </Tabs>
    </div>
  );
}
