import { presetActions } from "@/features/presets/actions";
import {
  ChartBarIcon,
  ChartLineIcon,
  EqualizerIcon,
  FadersIcon,
  HeadphonesIcon,
  LinkIcon,
  PaletteIcon,
  PencilSimpleIcon,
  SlidersHorizontalIcon,
  SpeakerHighIcon,
  WaveSquareIcon,
  WaveformIcon,
  ArrowBendUpRightIcon,
  ArrowUDownLeftIcon,
} from "@phosphor-icons/react/dist/ssr";
import {
  closeDialog,
  showDialog,
  type ActionMenu,
  type MenuAction,
} from "@/components/ui/actions/menu";
import { openAnalyzer, openInputPatch } from "@/features/console/overview-navigation";
import { QuickLabelEditor } from "@/features/console/setup/components/quick-label-editor";
import { useConsoleStore } from "@/features/console/stores/console-store";
import { useFaderBankStore } from "@/features/fader-bank/stores/fader-bank-store";
import { useLinkingStore } from "@/features/linking/stores/linking-store";
import { LinkPreview } from "@/features/linking/link-preview";
import { getFixedPairLabel } from "@/features/linking/pairs";
import { clearMeterPeaks, getMeterTarget } from "@/features/meter/inspection";
import { sourceIndex } from "@/features/routing/input-patch";
import { getChannelSourceLabel } from "@/features/routing/source-patching";
import { useRoutingStore } from "@/features/routing/stores/routing-store";
import type { SelectionTarget } from "@/features/selection/stores/selection-store";
import { inspectStrip, revealStrip, stripTitle } from "./navigation";

const inspect = (target: SelectionTarget): MenuAction => ({
  label: target.kind === "master" ? "Inspect Main LR" : "Inspect " + target.kind,
  icon: SlidersHorizontalIcon,
  run: () => inspectStrip(target),
});

const analyzer = (target: SelectionTarget): MenuAction => ({
  label: "Open spectrum analyzer",
  icon: WaveformIcon,
  run: () => {
    revealStrip(target);
    openAnalyzer(target);
  },
});

export function stripMenu(target: SelectionTarget): ActionMenu {
  const title = stripTitle(target);
  if (target.kind === "master") {
    return {
      title,
      items: [
        inspect(target),
        analyzer(target),
        {
          label: "Program & monitor outputs",
          icon: SpeakerHighIcon,
          divider: true,
          run: () => {
            useFaderBankStore.getState().setExpanded(false);
            useConsoleStore.setState({
              activeTab: "setup",
              activeSetupTab: "output",
              activeMode: null,
            });
          },
        },
        {
          label: "Audio diagnostics",
          icon: HeadphonesIcon,
          run: () => {
            useFaderBankStore.getState().setExpanded(false);
            useConsoleStore.setState({
              activeTab: "setup",
              activeSetupTab: "engine",
              activeMode: null,
            });
          },
        },
      ],
    };
  }
  const isChannel = target.kind === "channel";
  const source = isChannel
    ? useRoutingStore.getState().snapshot?.channel_sources[target.index]
    : null;
  const links = useLinkingStore.getState().snapshot?.[isChannel ? "channels" : "buses"] ?? [];
  const pair = getFixedPairLabel(target.index, links.length);
  const linked = links[target.index];
  const sourceLabel = source ? getChannelSourceLabel(source) : null;
  const edit = (initialTab: "color" | "icon") =>
    showDialog(<QuickLabelEditor target={target} initialTab={initialTab} onClose={closeDialog} />);
  const actions: MenuAction[] = [
    { label: "Rename or change color…", icon: PencilSimpleIcon, run: () => edit("color") },
    { label: "Choose icon…", icon: PaletteIcon, run: () => edit("icon") },
    { ...inspect(target), divider: true },
  ];
  if (isChannel) {
    actions.push({
      label: "Inspect source patch",
      icon: ArrowBendUpRightIcon,
      run: () => {
        revealStrip(target);
        openInputPatch(target.index);
      },
    });
  }
  return {
    title,
    detail: [sourceLabel, linked ? "Linked " + pair : null].filter(Boolean).join(" · "),
    items: [
      ...actions,
      {
        label: "Gate",
        icon: WaveSquareIcon,
        divider: true,
        run: () => inspectStrip(target, "gate"),
      },
      { label: "Dynamics", icon: ChartLineIcon, run: () => inspectStrip(target, "dynamics") },
      { label: "Equalizer", icon: EqualizerIcon, run: () => inspectStrip(target, "eq") },
      {
        label: isChannel ? "Bus sends" : "Channel sends",
        icon: FadersIcon,
        run: () => inspectStrip(target, "sends"),
      },
      { label: "Main LR & pan", icon: SpeakerHighIcon, run: () => inspectStrip(target, "main") },
      ...presetActions({ kind: "strip", target, scope: "all" })
        .slice(0, 2)
        .map((item, i) => (i ? item : { ...item, divider: true })),
      {
        label: (linked ? "Unlink " : "Preview link ") + (pair ?? "pair") + "…",
        icon: LinkIcon,
        disabled: !pair,
        divider: true,
        run: () => showDialog(<LinkPreview target={target} />),
      },
    ],
  };
}

// Physical inputs can feed zero, one or many channels. Use the applied
// patch, never the same-numbered strip or an uncommitted routing draft.
function inputMeterMenu(element: Element, input: number): ActionMenu {
  const sources = useRoutingStore.getState().snapshot?.channel_sources;
  const assigned = (sources ?? []).flatMap((source, index) =>
    sourceIndex(source) === input ? [index] : [],
  );
  return {
    title: "Input " + (input + 1) + " · Before patch",
    detail: !sources
      ? "Patch unavailable"
      : !assigned.length
        ? "No assigned channels"
        : "Assigned to " + assigned.length + (assigned.length === 1 ? " channel" : " channels"),
    valid: () => useRoutingStore.getState().snapshot?.channel_sources === sources,
    items: [
      ...assigned.map((index) => {
        const strip = { kind: "channel", index } as const;
        return {
          label: "Inspect " + stripTitle(strip),
          icon: SlidersHorizontalIcon,
          run: () => inspectStrip(strip, "config"),
        };
      }),
      {
        label: "Open input patch",
        divider: assigned.length > 0,
        icon: ArrowBendUpRightIcon,
        run: () => {
          if (assigned.length) openInputPatch(assigned[0]);
          else
            useConsoleStore.setState({
              activeTab: "routing",
              activeRoutingTab: "inputs",
              activeMode: null,
            });
        },
      },
      {
        label: "Clear peak holds",
        icon: ArrowUDownLeftIcon,
        divider: true,
        run: () => clearMeterPeaks(element),
      },
    ],
  };
}

export function meterMenu(element: Element, x?: number): ActionMenu | null {
  const target = getMeterTarget(element, x);
  if (!target) return null;
  if (target.kind === "input") return inputMeterMenu(element, target.index);
  const items = [inspect(target), analyzer(target)];
  if (target.kind !== "master") {
    items.push({
      label: "Open equalizer",
      icon: EqualizerIcon,
      run: () => inspectStrip(target, "eq"),
    });
  }
  if (element.closest(".meter-page canvas[data-meter-kind]")) {
    items.push({
      label: "Clear peak holds",
      icon: ArrowUDownLeftIcon,
      divider: true,
      run: () => clearMeterPeaks(element),
    });
  } else {
    items.push({
      label: "Open meters",
      icon: ChartBarIcon,
      divider: true,
      run: () => {
        useFaderBankStore.getState().setExpanded(false);
        useConsoleStore.setState({
          activeMode: null,
          activeTab: "meters",
          activeMeterTab:
            target.kind === "channel" ? "channels" : target.kind === "bus" ? "buses" : "io",
        });
      },
    });
  }
  return { title: stripTitle(target), items };
}
