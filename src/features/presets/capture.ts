import { stripTitle } from "@/features/actions/navigation";
import { getProcessingStrip } from "@/features/console/home/processing-target";
import { names } from "@/features/effects/rack";
import { useEngineStore } from "@/features/engine/stores/engine-store";
import type { EffectKind, EffectSettings, Effects } from "@/features/engine/types";
import { useLinkingStore } from "@/features/linking/stores/linking-store";
import { useRoutingStore } from "@/features/routing/stores/routing-store";
import { getFixedPairLabel } from "@/features/linking/pairs";
import {
  captureProcessing,
  captureTone,
  forContext,
  type PresetContext,
  type PresetData,
  validData,
} from "./model";

export function contextLabel(ctx: PresetContext) {
  if (ctx.kind === "strip") return stripTitle(ctx.target);
  if (ctx.kind === "effect") return names[ctx.effect] + " return";
  return "Live input patch";
}

function currentReturn(engine: Effects, kind: EffectKind): EffectSettings {
  if (kind === "reverb") return { kind, settings: engine.reverb };
  if (kind === "delay") return { kind, settings: engine.delay };
  return { kind, settings: engine.chorus };
}

export type Capture = {
  name: string;
  data: PresetData;
  linked?: string | null;
  slot?: EffectSettings;
};

export function capture(ctx: PresetContext): Capture | null {
  const engine = useEngineStore.getState().state;
  if (!engine) return null;
  const name = contextLabel(ctx);
  if (ctx.kind === "effect") {
    const data = captureTone(engine, ctx.effect);
    return validData(data) ? { name, data, slot: currentReturn(engine, ctx.effect) } : null;
  }
  if (ctx.kind === "inputs") {
    const sources = useRoutingStore.getState().snapshot?.channel_sources;
    const data: PresetData = { kind: "inputs", sources: sources?.map((s) => ({ ...s })) ?? [] };
    return validData(data) ? { name, data } : null;
  }
  const strip = getProcessingStrip(engine, ctx.target);
  if (!strip) return null;
  const links =
    useLinkingStore.getState().snapshot?.[ctx.target.kind === "channel" ? "channels" : "buses"];
  const linked = links?.[ctx.target.index]
    ? getFixedPairLabel(ctx.target.index, links.length)
    : null;
  const data = forContext({ kind: "strip", settings: captureProcessing(strip) }, ctx);
  return data && validData(data) ? { name, data, linked } : null;
}
