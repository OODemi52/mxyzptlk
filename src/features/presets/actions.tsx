import {
  ArrowCounterClockwiseIcon,
  BooksIcon,
  ClipboardTextIcon,
  CopyIcon,
  FloppyDiskIcon,
} from "@phosphor-icons/react/dist/ssr";
import { type MenuAction, showDialog } from "@/components/ui/actions/menu";
import { revealStrip } from "@/features/actions/navigation";
import { useConsoleStore } from "@/features/console/stores/console-store";
import { stagePresetPatch } from "@/features/console/routing/use-input-patch";
import { names } from "@/features/effects/rack";
import { useFaderBankStore } from "@/features/fader-bank/stores/fader-bank-store";
import { acknowledge } from "@/features/status/feedback";
import { areWritesPaused, mixRevision } from "@/services/latest-write";
import { capture } from "./capture";
import { PresetMessage, RecallPreset, SavePreset } from "./dialogs";
import {
  defaults,
  forContext,
  type Preset,
  type PresetContext,
  scopeName,
  titles,
  validData,
} from "./model";
import { usePresets } from "./store";

export function browsePresets(ctx: PresetContext) {
  if (ctx.kind === "strip") revealStrip(ctx.target);
  else useFaderBankStore.getState().setExpanded(false);
  usePresets.setState({
    tab: ctx.kind === "effect" ? ctx.effect : ctx.kind,
    scope: ctx.kind === "strip" ? ctx.scope : "all",
  });
  useConsoleStore.setState({ activeTab: "library", activeMode: null, activeLibraryTab: "presets" });
}

export function reviewPreset(ctx: PresetContext, preset: Preset) {
  if (areWritesPaused()) {
    showDialog(<PresetMessage message="Wait for the mix to refresh before reviewing presets." />);
    return;
  }
  const data = forContext(preset.data, ctx);
  const preview = capture(ctx);
  if (!data || !validData(data) || !preview) {
    showDialog(<PresetMessage message="Choose a compatible channel, bus or effect." />);
    return;
  }
  if (data.kind === "inputs") {
    const error = stagePresetPatch(data.sources);
    if (error) {
      showDialog(<PresetMessage message={error} />);
      return;
    }
    useFaderBankStore.getState().setExpanded(false);
    useConsoleStore.setState({
      activeTab: "routing",
      activeRoutingTab: "inputs",
      activeMode: null,
    });
    return;
  }
  showDialog(
    <RecallPreset
      ctx={ctx}
      preview={preview}
      preset={{ ...preset, data }}
      revision={mixRevision()}
    />,
  );
}

export function saveCurrent(ctx: PresetContext) {
  const current = areWritesPaused() ? null : capture(ctx);
  if (current) showDialog(<SavePreset preset={current} revision={mixRevision()} />);
  else showDialog(<PresetMessage message="Wait for the current mixer settings to load." />);
}

export function presetActions(ctx: PresetContext): MenuAction[] {
  const { clipboard, warning } = usePresets.getState();
  const source = clipboard && forContext(clipboard.data, ctx);
  const label =
    ctx.kind === "strip"
      ? titles[ctx.scope]
      : ctx.kind === "inputs"
        ? "input patch"
        : names[ctx.effect] + " tone";
  const available = !!capture(ctx);
  const actions: MenuAction[] = [
    {
      label: "Copy " + label,
      icon: CopyIcon,
      disabled: !available,
      run: () => {
        const preset = capture(ctx);
        if (!preset) return;
        usePresets.setState({ clipboard: { name: preset.name, data: preset.data } });
        acknowledge("Copied " + scopeName(preset.data) + " · " + preset.name);
      },
    },
    {
      label: "Paste " + (source ? scopeName(source) : label) + "…",
      icon: ClipboardTextIcon,
      disabled: !source || !available,
      description: source ? clipboard?.name : undefined,
      run: () => {
        if (clipboard) reviewPreset(ctx, clipboard);
      },
    },
    {
      label: ctx.kind === "inputs" ? "Save live patch…" : "Save as preset…",
      icon: FloppyDiskIcon,
      disabled: !!warning || !available,
      run: () => saveCurrent(ctx),
    },
    { label: "Browse presets", icon: BooksIcon, run: () => browsePresets(ctx) },
  ];
  if (ctx.kind === "strip" && ctx.scope !== "all") {
    actions.push({
      label: "Reset " + label + "…",
      icon: ArrowCounterClockwiseIcon,
      disabled: !available,
      divider: true,
      run: () =>
        reviewPreset(ctx, { name: label + " reset", data: { kind: "strip", settings: defaults } }),
    });
  }
  return actions;
}
