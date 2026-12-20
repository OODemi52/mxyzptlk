import { useRef } from "react";
import { Tabs } from "@heroui/react";
import { useMutation } from "@tanstack/react-query";
import { PowerIcon, MetronomeIcon, FadersIcon, StackIcon } from "@phosphor-icons/react/dist/ssr";
import { menuRef, reviewChange } from "@/components/ui/actions/menu";
import { AppSelect } from "@/components/ui/app-select";
import { LedButton } from "@/components/ui/button/led-button";
import { useEngineStore } from "@/features/engine/stores/engine-store";
import type { EffectKind } from "@/features/engine/types";
import { useConsoleStore } from "@/features/console/stores/console-store";
import { LevelBar } from "@/features/console/home/components/level-bar";
import { useOutputMeterState } from "@/features/console/home/hooks/use-output-meter-state";
import { useMuteGroupsStore } from "@/features/mute-groups/stores/mute-groups-store";
import { useLinkingStore } from "@/features/linking/stores/linking-store";
import {
  describeCommandError,
  useCommandStatusStore,
} from "@/features/status/stores/command-status-store";
import { useSendOnFader } from "@/features/routing/hooks/use-send-on-fader";
import { getBusDisplayName } from "@/features/routing/strip-identity";
import { useRoutingStore } from "@/features/routing/stores/routing-store";
import { prepareEffectBus } from "@/services/api/effects";
import { runMixTransaction } from "@/services/mix-transaction";
import { useEffectSlot } from "../hooks/use-effect-slot";
import { effectMenu, openEffect, toggleEffectSends } from "../effect-actions";
import {
  describeTone,
  matchesPreset,
  names,
  presets,
  returnState,
  slots,
  tapInterval,
} from "../rack";
import { EffectPlot } from "./effect-plot";
import { RackOverview } from "./rack-overview";
import "./effects.css";
import "./rack-overview.css";

function SlotLabel({ kind }: { kind: EffectKind }) {
  const settings = useEngineStore((s) => s.state?.[kind]);
  const direct = useRoutingStore((s) => s.snapshot?.buses[settings?.bus_index ?? -1]?.to_master);
  const on = settings && returnState(kind, settings.enabled, direct ?? true) === "on";
  return (
    <span className="fx-tab">
      <span>
        <i data-on={on} />
        {names[kind]}
      </span>
      <small>
        {settings ? (
          <>
            Bus {settings.bus_index + 1}
            <span className="fx-tab-gain">
              {" "}
              · {on ? settings.return_gain_db.toFixed(1) + " dB" : "Off"}
            </span>
          </>
        ) : (
          "Unavailable"
        )}
      </small>
    </span>
  );
}

function FeedMeter({ index, muted }: { index: number; muted: boolean }) {
  const reading = useOutputMeterState({ kind: "bus", index });
  return <LevelBar label={muted ? "Muted" : "Post-fader"} reading={reading} muted={muted} />;
}

function TapTempo({ onTap }: { onTap: (ms: number) => void }) {
  const last = useRef<number | null>(null);
  return (
    <LedButton
      led="amber"
      size="sm"
      onPress={() => {
        const now = performance.now();
        const time = tapInterval(last.current, now);
        last.current = now;
        if (time !== null) onTap(time);
      }}
    >
      <MetronomeIcon size={16} />
      Tap tempo
    </LedButton>
  );
}

function EffectPage() {
  const { kind, settings, update } = useEffectSlot();
  const index = settings?.bus_index ?? -1;
  const routing = useRoutingStore((s) => s.snapshot);
  const bus = routing?.buses[index];
  const linked = useLinkingStore((s) => s.snapshot?.buses[index]);
  const groupMuted = useMuteGroupsStore((s) =>
    s.snapshot?.groups.some((g) => g.active && g.buses[index]),
  );
  const feed = useEngineStore((s) => s.state?.buses[index]);
  const sends = useSendOnFader();
  const fadersActive =
    sends.active && sends.mode === "bus-target" && sends.targetBusIndex === index;
  const prepare = useMutation({
    mutationFn: () => runMixTransaction(() => prepareEffectBus(kind, index)),
    onError: (error) =>
      useCommandStatusStore
        .getState()
        .show(names[kind] + " setup · " + describeCommandError(error)),
  });
  if (!settings || !routing) return <p>Effect unavailable. Check the audio engine.</p>;
  const name = getBusDisplayName(bus, index);
  const dry = bus?.to_master ?? true;
  const active = returnState(kind, settings.enabled, dry) === "on";
  const muted = Boolean(feed?.muted || groupMuted);
  const count = routing.channel_routes.filter(
    (route) => route.sends[index]?.enabled && route.sends[index].level > 0,
  ).length;
  const title = describeTone(settings).primary;
  const toggleSends = () => toggleEffectSends(index);
  const prepareBus = async () => {
    if (!bus || prepare.isPending) return;
    if (
      (await reviewChange({
        title: "Prepare bus for " + names[kind] + "?",
        detail: name,
        message:
          "Its direct Main LR audio will stop. Existing sends and bus level stay as set. The return will stay bypassed.",
        accept: "Prepare bus",
      })) &&
      useRoutingStore.getState().snapshot?.buses[index] === bus &&
      useEngineStore.getState().state?.[kind].bus_index === index
    )
      prepare.mutate();
  };
  return (
    <div className="fx-page" data-effect={kind} ref={menuRef(() => effectMenu(kind))}>
      <div className="fx-panel">
        <div className="fx-row">
          <strong>{title}</strong>
          {"time_ms" in settings && <TapTempo onTap={(time_ms) => update({ time_ms })} />}
          <LedButton
            led="green"
            isToggle
            isLit={active}
            size="sm"
            className="ml-auto"
            isDisabled={prepare.isPending || (!settings.enabled && dry)}
            onPress={() => update({ enabled: !settings.enabled })}
          >
            <PowerIcon size={15} />
            {active ? "On" : settings.enabled ? "Blocked" : "Bypassed"}
          </LedButton>
        </div>
        <EffectPlot settings={settings} />
        <div className="fx-presets" role="group" aria-label="Presets">
          {presets[kind].map(({ label, values }) => (
            <button
              type="button"
              key={label}
              aria-pressed={matchesPreset(settings, values)}
              onClick={() => update(values)}
            >
              {label}
            </button>
          ))}
        </div>
      </div>
      <div className="fx-panel fx-routing">
        <div className="fx-row">
          <span className="screen-caption">Send bus</span>
          <AppSelect
            ariaLabel={names[kind] + " feed bus"}
            compact
            className="min-w-0 flex-1"
            value={bus ? String(index) : null}
            placeholder="Choose a bus"
            isDisabled={prepare.isPending}
            options={routing.buses.map((item, i) => {
              const label = i + 1 + " · " + getBusDisplayName(item, i);
              return { id: String(i), label, textValue: label };
            })}
            onChange={(id) => {
              if (id !== null && Number(id) !== index) {
                if (fadersActive) toggleSends();
                update({ bus_index: Number(id), enabled: false });
              }
            }}
          />
          {dry ? (
            <LedButton
              led="amber"
              size="sm"
              isDisabled={!bus || linked || settings.enabled || prepare.isPending}
              onPress={prepareBus}
            >
              {prepare.isPending ? "Preparing…" : "Prepare bus"}
            </LedButton>
          ) : (
            <LedButton led="amber" size="sm" isToggle isLit={fadersActive} onPress={toggleSends}>
              <FadersIcon size={14} />
              {fadersActive ? "Exit sends" : "Sends on faders"}
            </LedButton>
          )}
        </div>
        <FeedMeter index={index} muted={muted} />
        <div className="fx-note" data-warning={dry || muted || !count}>
          {dry
            ? settings.enabled
              ? "Switch off the return before preparing this bus."
              : linked
                ? "Choose an unlinked bus."
                : "Choose an unused bus. Preparing it removes its direct Main LR route."
            : muted
              ? groupMuted
                ? "A mute group is silencing this bus."
                : "Unmute the bus to feed this effect."
              : !count
                ? "Enable channel sends to this bus. Use Post Fader to follow channel levels."
                : count +
                  " send" +
                  (count === 1 ? "" : "s") +
                  " · Bus " +
                  (feed?.gain_db ?? 0).toFixed(1) +
                  " dB · Return to Main LR"}
        </div>
      </div>
    </div>
  );
}

export function EffectsRack() {
  const kind = useConsoleStore((s) => s.activeEffect);
  const rackVisible = useConsoleStore((s) => s.rackVisible);
  return (
    <div className="screen-tabs fx-rack">
      <Tabs
        aria-label="Effects"
        selectedKey={rackVisible ? "rack" : kind}
        onSelectionChange={(key) => {
          if (key === "rack") useConsoleStore.setState({ rackVisible: true });
          else openEffect(key as EffectKind);
        }}
        className="flex h-full min-h-0 flex-col"
      >
        <Tabs.ListContainer className="shrink-0">
          <Tabs.List className="screen-tab-list">
            <Tabs.Tab id="rack" className="screen-tab" aria-label="Rack">
              <span className="fx-tab">
                <span>
                  <StackIcon size={14} weight="bold" />
                  Rack
                </span>
                <small>Overview</small>
              </span>
            </Tabs.Tab>
            {slots.map((slot) => (
              <Tabs.Tab
                key={slot}
                id={slot}
                aria-label={names[slot]}
                className="screen-tab"
                ref={menuRef(() => effectMenu(slot))}
              >
                <SlotLabel kind={slot} />
              </Tabs.Tab>
            ))}
          </Tabs.List>
        </Tabs.ListContainer>
        <Tabs.Panel id="rack" className="min-h-0 flex-1 overflow-hidden">
          {rackVisible && <RackOverview />}
        </Tabs.Panel>
        {slots.map((slot) => (
          <Tabs.Panel key={slot} id={slot} className="min-h-0 flex-1 overflow-auto">
            {!rackVisible && slot === kind && <EffectPage key={slot} />}
          </Tabs.Panel>
        ))}
      </Tabs>
    </div>
  );
}
