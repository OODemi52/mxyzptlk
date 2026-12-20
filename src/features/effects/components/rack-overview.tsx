import { CaretRightIcon, DotsThreeIcon, PowerIcon } from "@phosphor-icons/react/dist/ssr";
import { menuRef, openMenu } from "@/components/ui/actions/menu";
import { LedButton } from "@/components/ui/button/led-button";
import { PeakLanes } from "@/features/console/meters/peak-lanes";
import { useConsoleStore } from "@/features/console/stores/console-store";
import { useEngineStore } from "@/features/engine/stores/engine-store";
import type { EffectKind } from "@/features/engine/types";
import { useMuteGroupsStore } from "@/features/mute-groups/stores/mute-groups-store";
import { useRoutingStore } from "@/features/routing/stores/routing-store";
import { getBusDisplayName } from "@/features/routing/strip-identity";
import { effectMenu, openEffect } from "../effect-actions";
import { updateSlot } from "../hooks/use-effect-slot";
import { describeTone, matchesPreset, names, presets, returnState, slots } from "../rack";
import { EffectPlot } from "./effect-plot";

function RackModule({ kind, number }: { kind: EffectKind; number: number }) {
  const settings = useEngineStore((s) => s.state?.[kind]);
  const index = settings?.bus_index ?? -1;
  const bus = useRoutingStore((s) => s.snapshot?.buses[index]);
  const sends = useRoutingStore(
    (s) =>
      s.snapshot?.channel_routes.filter(
        (route) => route.sends[index]?.enabled && route.sends[index].level > 0,
      ).length ?? 0,
  );
  const groupMuted = useMuteGroupsStore((s) =>
    s.snapshot?.groups.some((g) => g.active && g.buses[index]),
  );
  const muted = useEngineStore((s) => s.state?.buses[index]?.muted) || groupMuted;
  const selected = useConsoleStore((s) => s.activeEffect === kind);
  const name = names[kind];
  if (!settings || !bus) return <p className="screen-block">{name} unavailable</p>;

  const state = returnState(kind, settings.enabled, bus.to_master);
  const { primary, secondary } = describeTone(settings);
  const preset = presets[kind].find(({ values }) => matchesPreset(settings, values));
  const activity = muted
    ? "Bus muted"
    : sends === 0
      ? "No sends"
      : sends + (sends === 1 ? " send" : " sends");
  const busName = getBusDisplayName(bus, index);
  const gain = settings.return_gain_db.toFixed(1) + " dB";
  const menu = () => effectMenu(kind);
  return (
    <article
      className="screen-block rack-module"
      aria-label={name}
      ref={menuRef(menu)}
      data-effect={kind}
      data-inspected={selected}
    >
      <button
        className="rack-open"
        type="button"
        aria-label={"Open " + name}
        aria-description={
          busName +
          " post-fader · " +
          activity +
          " · " +
          primary +
          " · " +
          secondary +
          " · Return " +
          gain
        }
        onClick={() => openEffect(kind)}
      >
        <span className="rack-source">
          <span className="rack-id">
            FX {number} <span>{preset?.label ?? "Custom"}</span>
          </span>
          <strong>
            {name} <CaretRightIcon weight="bold" />
          </strong>
          <span className="truncate" title={busName}>
            Bus {index + 1}
            {busName !== "Bus " + (index + 1) && (
              <span className="rack-bus-name"> · {busName}</span>
            )}
          </span>
          <span data-warning={Boolean(muted || !sends)}>{activity}</span>
        </span>
        <div className="rack-tone">
          <EffectPlot settings={settings} compact />
          <div>
            <strong>{primary}</strong>
            <span>{secondary}</span>
          </div>
        </div>
        <PeakLanes source={kind} bus={index} vertical />
      </button>
      <div className="rack-actions">
        <span>
          <small>Return</small> {gain}
        </span>
        {state === "setup" ? (
          <LedButton
            size="sm"
            led="amber"
            className="rack-setup"
            aria-label={"Set up " + name}
            onPress={() => openEffect(kind)}
          >
            Set up <CaretRightIcon size={12} weight="bold" />
          </LedButton>
        ) : (
          <LedButton
            size="sm"
            isToggle
            led="green"
            isLit={state === "on"}
            aria-label={(settings.enabled ? "Bypass " : "Enable ") + name}
            onPress={() => {
              useConsoleStore.setState({ activeEffect: kind });
              updateSlot(kind, { enabled: !settings.enabled });
            }}
          >
            {state !== "blocked" && <PowerIcon size={15} />}
            {state === "blocked" ? "Blocked" : settings.enabled ? "On" : "Off"}
          </LedButton>
        )}
        <button
          type="button"
          className="rack-menu"
          aria-label={name + " actions"}
          aria-haspopup="menu"
          onClick={(event) => openMenu(menu(), event.currentTarget)}
        >
          <DotsThreeIcon size={22} weight="bold" />
        </button>
      </div>
    </article>
  );
}

export function RackOverview() {
  return (
    <div className="rack-overview">
      {slots.map((kind, i) => (
        <RackModule key={kind} kind={kind} number={i + 1} />
      ))}
    </div>
  );
}
