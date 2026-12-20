import { CaretRightIcon } from "@phosphor-icons/react/dist/ssr";
import { menuRef } from "@/components/ui/actions/menu";
import { processorMenu } from "@/features/actions/processing-menu";
import { stripMenu } from "@/features/actions/strip-menu";
import { useConsoleStore, type ConsoleHomeTab } from "@/features/console/stores/console-store";
import { useEngineStore } from "@/features/engine/stores/engine-store";
import { useMuteGroupsStore } from "@/features/mute-groups/stores/mute-groups-store";
import { useChannelSourceActive } from "@/features/routing/hooks/use-channel-source-active";
import { useRoutingStore } from "@/features/routing/stores/routing-store";
import type { StripTarget } from "@/features/routing/types";
import { getProcessingStrip } from "../processing-target";

type Step = {
  name: string;
  page: ConsoleHomeTab;
  active: boolean;
  description: string;
  warn?: boolean;
};

// These are navigation keys, never power switches. The order matches the DSP.
export function SignalPath({ target }: { target: StripTarget }) {
  const isChannel = target.kind === "channel";
  const index = target.index;
  const strip = useEngineStore((s) => getProcessingStrip(s.state, target));
  const source = useRoutingStore((s) =>
    isChannel ? s.snapshot?.channel_sources[index] : undefined,
  );
  const live = useChannelSourceActive(isChannel ? index : null);
  const route = useRoutingStore((s) =>
    isChannel ? s.snapshot?.channel_routes[index]?.to_master : s.snapshot?.buses[index]?.to_master,
  );
  const group = useMuteGroupsStore((s) =>
    s.snapshot?.groups.find((g) => g.active && (isChannel ? g.channels : g.buses)[index]),
  );
  if (!strip) return null;
  const muted = strip.muted || !!group;
  const assigned = source?.kind === "input_channel";
  const sourceLabel = assigned ? "In " + (source.channel_index + 1) : "Off";
  const steps: Step[] = [
    isChannel
      ? {
          name: sourceLabel,
          page: "config",
          active: live,
          warn: !live,
          description: !assigned
            ? "No source assigned"
            : live
              ? "Input configuration"
              : "Source unavailable",
        }
      : { name: "Sends", page: "sends", active: true, description: "Channels feeding this bus" },
    { name: "Gate", page: "gate", active: strip.expander_enabled, description: "Gate / expander" },
    {
      name: "EQ",
      page: "eq",
      active: strip.eq_bands.some((b) => b.enabled),
      description: "Equalizer",
    },
    { name: "Comp", page: "dynamics", active: strip.compressor_enabled, description: "Compressor" },
    {
      name: muted ? "Mute" : route ? "Main LR" : "LR off",
      page: "main",
      active: !!route && !muted,
      warn: muted,
      description: group
        ? "Muted by " + group.name
        : strip.muted
          ? "Strip muted"
          : route
            ? "Assigned to Main LR"
            : "Direct Main LR assignment off",
    },
  ];
  return (
    <nav className="signal-path" aria-label="Signal path">
      {steps.map(({ name, page, active, description, warn }, i) => {
        const stage = page === "gate" || page === "dynamics" || page === "eq" ? page : null;
        const label = description + (stage ? (active ? " · Active" : " · Bypassed") : "");
        return (
          <div key={page}>
            {!!i && <CaretRightIcon aria-hidden="true" size={11} weight="bold" />}
            <button
              type="button"
              title={label}
              aria-label={"Inspect " + label}
              ref={menuRef(() => (stage ? processorMenu(target, stage) : stripMenu(target)))}
              data-active={active}
              data-warn={warn}
              onClick={() => useConsoleStore.getState().setActiveHomeTab(page)}
            >
              <i />
              {name}
            </button>
          </div>
        );
      })}
    </nav>
  );
}
