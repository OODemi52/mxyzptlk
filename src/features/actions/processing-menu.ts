import {
  ArrowCounterClockwiseIcon,
  EqualizerIcon,
  PowerIcon,
  SlidersHorizontalIcon,
} from "@phosphor-icons/react/dist/ssr";
import type { ActionMenu } from "@/components/ui/actions/menu";
import { BAND_LABELS } from "@/features/eq/constants";
import { editBand } from "@/features/eq/edit";
import { useEqUiStore } from "@/features/eq/stores/eq-ui-store";
import type { EqTarget } from "@/features/eq/types";
import { useEngineStore } from "@/features/engine/stores/engine-store";
import { getProcessingStrip } from "@/features/console/home/processing-target";
import { presetActions, reviewPreset } from "@/features/presets/actions";
import { captureProcessing, defaults, titles, type Stage } from "@/features/presets/model";
import type { StripTarget } from "@/features/routing/types";
import { inspectStrip, stripTitle } from "./navigation";

export function processorMenu(strip: StripTarget, scope: Stage): ActionMenu {
  const target = { kind: strip.kind, index: strip.index };
  return {
    title: titles[scope] + " · " + stripTitle(target),
    items: [
      {
        label: "Inspect " + titles[scope],
        icon: SlidersHorizontalIcon,
        run: () => inspectStrip(target, scope),
      },
      ...presetActions({ kind: "strip", target, scope }).map((item, i) =>
        i ? item : { ...item, divider: true },
      ),
    ],
  };
}

export function eqBandMenu(target: EqTarget, index: number): ActionMenu {
  const strip = { kind: target.kind, index: target.index };
  const current = () => getProcessingStrip(useEngineStore.getState().state, strip);
  const band = current()?.eq_bands[index];
  const label = BAND_LABELS[index];
  if (!band) return { title: "Band unavailable", items: [] };
  const valid = () => current()?.eq_bands[index] === band;
  return {
    title: label + " · " + stripTitle(strip),
    detail: Math.round(band.frequency_hz) + " Hz · " + (band.enabled ? "Active" : "Bypassed"),
    valid,
    items: [
      {
        label: "Inspect " + label,
        icon: EqualizerIcon,
        run: () => useEqUiStore.getState().setSelectedBandIndex(index),
      },
      {
        label: band.enabled ? "Bypass filter" : "Enable filter",
        icon: PowerIcon,
        run: () => editBand(target, index, { enabled: !band.enabled }),
      },
      {
        label: "Reset this band…",
        icon: ArrowCounterClockwiseIcon,
        run: () => {
          const live = current();
          if (!live || !valid()) return;
          const { eq } = captureProcessing(live);
          eq[index] = { ...defaults.eq[index] };
          reviewPreset(
            { kind: "strip", target: strip, scope: "eq" },
            { name: label + " reset", data: { kind: "strip", settings: { eq } } },
          );
        },
      },
      ...presetActions({ kind: "strip", target: strip, scope: "eq" }).map((item, i) =>
        i ? item : { ...item, divider: true },
      ),
    ],
  };
}
