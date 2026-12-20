import { useLayoutEffect, useRef } from "react";
import { useEngineStore } from "@/features/engine/stores/engine-store";
import { CLEAR_METER_PEAKS, meterColumn } from "@/features/meter/inspection";
import {
  dbToIndex,
  dbToLitCount,
  defaultPalette,
  getZoneForDb,
  indexToDb,
  toDb,
} from "@/features/meter/utils/utils";
import { useMuteGroupsStore } from "@/features/mute-groups/stores/mute-groups-store";
import { isChannelSourceActive } from "@/features/routing/source-patching";
import { getStripColorTokens } from "@/features/routing/strip-colors";
import { useRoutingStore } from "@/features/routing/stores/routing-store";
import { useSelectionStore } from "@/features/selection/stores/selection-store";

type MeterKind = "channel" | "bus" | "input";
type MeterTap = "level" | "post" | "expander" | "compressor";
const scales = {
  level: [0, -12, -24, -36, -48, -60],
  post: [0, -12, -24, -36, -48, -60],
  expander: [0, -6, -12, -18],
  compressor: [0, -6, -12, -18, -24],
};
const prefixes = { channel: "CH", bus: "BUS", input: "IN" };
const peakHoldMs = 1800;

function MeterNumbers({ kind, count }: { kind: MeterKind; count: number }) {
  const strips = useRoutingStore((s) =>
    kind === "input" ? null : kind === "channel" ? s.snapshot?.channel_routes : s.snapshot?.buses,
  );
  const target = useSelectionStore((s) => s.selectedTarget);
  return (
    <div className="meter-grid meter-numbers" aria-hidden="true">
      <span>{prefixes[kind]}</span>
      {Array.from({ length: count }, (_, index) => {
        const color = strips?.[index]?.color;
        return (
          <span
            key={index}
            data-selected={target.kind === kind && target.index === index}
            style={color ? { borderColor: getStripColorTokens(color).accent } : undefined}
          >
            <b>{index + 1}</b>
          </span>
        );
      })}
    </div>
  );
}

/** One canvas per tap, with no meter traffic going through React. */
export function MeterGrid({
  kind,
  tap,
  label,
  count,
}: {
  kind: MeterKind;
  tap: MeterTap;
  label: string;
  count: number;
}) {
  const surface = useRef<HTMLCanvasElement>(null);
  const readout = useRef<HTMLSpanElement>(null);
  const name = useRef<HTMLSpanElement>(null);
  const level = tap === "level" || tap === "post";
  const units = level ? "Peak · dBFS" : "dB";

  useLayoutEffect(() => {
    if (!surface.current || !readout.current || !name.current || !count) return;
    const canvas = surface.current;
    const display = readout.current;
    const identity = name.current;
    const ctx = canvas.getContext("2d");
    if (!ctx) return;

    const segments = level ? 21 : 16;
    const scale = scales[tap];
    const range = Math.abs(scale[scale.length - 1]);
    const colors = Array.from({ length: segments }, (_, i) =>
      level
        ? defaultPalette[getZoneForDb(indexToDb(i, segments, -range, 0))].fill
        : defaultPalette.clip.fill,
    );
    const previous = new Int16Array(count).fill(-1);
    const held = new Uint8Array(count);
    const holdUntil = new Float64Array(count);
    const group = kind === "channel" ? "channels" : "buses";
    let frame = 0;
    let gap = 0;
    let pixel = 1;
    let focus = 0;
    let hovered = -1;

    const draw = (now: number) => {
      frame = 0;
      if (document.hidden) return;
      const { state, signal } = useEngineStore.getState();
      const routing = useRoutingStore.getState().snapshot;
      const sources = routing?.channel_sources;
      const groups = useMuteGroupsStore.getState().snapshot?.groups;
      const step = (canvas.width + gap) / count;
      const height = (canvas.height + pixel) / segments;
      const inspected = hovered >= 0 ? hovered : document.activeElement === canvas ? focus : -1;
      const label =
        inspected < 0 || kind === "input"
          ? ""
          : ((kind === "channel" ? routing?.channel_routes : routing?.buses)?.[inspected]?.name ??
            "");
      if (identity.textContent !== label) identity.textContent = label;
      const inputs = signal?.details?.kind === "io" ? signal.details.inputs : null;
      const levels = tap === "post" ? signal?.levels.post_fader_channels : signal?.levels[group];
      const reduction = !level ? signal?.[tap][group] : null;
      let text = units;
      for (let i = 0; i < count; i++) {
        const active =
          kind === "bus" ||
          (kind === "channel"
            ? isChannelSourceActive(sources?.[i], signal?.input)
            : inputs && signal?.input.connected && i < signal.input.channels);
        const sample = !active
          ? 0
          : kind === "input"
            ? (inputs?.[i] ?? 0)
            : level
              ? (levels?.[i]?.peak ?? 0)
              : (reduction?.[i] ?? 0);
        if (i === inspected) {
          const value = level
            ? (sample > 0 ? (20 * Math.log10(sample)).toFixed(1) : "−∞") + " dBFS"
            : sample.toFixed(1) + " dB";
          text = prefixes[kind] + " " + (i + 1) + " · " + (active ? value : "No input");
        }
        const muted =
          level &&
          kind !== "input" &&
          (state?.[group][i]?.muted || groups?.some((g) => g.active && g[group][i]));
        const lit = level
          ? sample >= 0.001
            ? 1 + dbToIndex(toDb(sample), segments)
            : 0
          : dbToLitCount(-sample, segments, 0, range);
        if (!active || lit >= held[i] || now >= holdUntil[i]) {
          held[i] = lit;
          holdUntil[i] = now + peakHoldMs;
        }
        // One packed key captures all visible state. No redraw when only the
        // fader value or the precise reading inside an LED step has changed.
        const key = lit | (muted ? 32 : 0) | (held[i] << 6) | (i === inspected ? 2048 : 0);
        if (key === previous[i]) continue;
        previous[i] = key;

        const x = Math.round(i * step);
        const width = Math.max(1, Math.round((i + 1) * step - gap) - x);
        ctx.clearRect(x, 0, width, canvas.height);
        for (let j = 0; j < segments; j++) {
          const line = level ? segments - j - 1 : j;
          const y = Math.round(line * height);
          ctx.fillStyle =
            j >= lit ? defaultPalette.unlit : muted ? defaultPalette.muted : colors[j];
          ctx.fillRect(x, y, width, Math.max(1, Math.round((line + 1) * height) - pixel - y));
        }
        if (held[i] > lit) {
          const line = level ? segments - held[i] : held[i] - 1;
          ctx.fillStyle = muted ? defaultPalette.muted : colors[held[i] - 1];
          ctx.fillRect(x, Math.round(line * height), width, pixel);
        }
        if (i === inspected) {
          ctx.lineWidth = pixel;
          ctx.strokeStyle = "#ffffffc0";
          ctx.strokeRect(x + pixel / 2, pixel / 2, width - pixel, canvas.height - pixel);
        }
      }
      if (display.textContent !== text) display.textContent = text;
      if (document.activeElement === canvas) {
        const channel = String(inspected + 1);
        if (canvas.getAttribute("aria-valuenow") !== channel)
          canvas.setAttribute("aria-valuenow", channel);
        const description = label ? label + " · " + text : text;
        if (canvas.getAttribute("aria-valuetext") !== description)
          canvas.setAttribute("aria-valuetext", description);
      }
    };

    function schedule() {
      if (!frame && !document.hidden) frame = requestAnimationFrame(draw);
    }
    function resize() {
      const ratio = window.devicePixelRatio || 1;
      pixel = Math.max(1, Math.round(ratio));
      const columnGap = parseFloat(getComputedStyle(canvas.parentElement!).columnGap) || 1;
      gap = columnGap * ratio;
      canvas.width = Math.round(canvas.clientWidth * ratio);
      canvas.height = Math.round(canvas.clientHeight * ratio);
      previous.fill(-1);
      schedule();
    }
    function point(event: MouseEvent) {
      const x = (event.offsetX * canvas.width) / canvas.clientWidth;
      const column = meterColumn(x, canvas.width, gap, count);
      if (column === hovered) return;
      hovered = column;
      focus = hovered;
      schedule();
    }
    function leave() {
      hovered = -1;
      schedule();
    }
    function select() {
      if (kind !== "input") useSelectionStore.getState().setSelectedTarget({ kind, index: focus });
    }
    function click(event: MouseEvent) {
      if (event.button !== 0 || event.ctrlKey) return;
      if (event.detail) point(event);
      select();
    }
    function clearPeaks() {
      held.fill(0);
      schedule();
    }
    function stepChannel(event: KeyboardEvent) {
      switch (event.key) {
        case "ArrowLeft":
        case "ArrowDown":
          focus = Math.max(0, focus - 1);
          break;
        case "ArrowRight":
        case "ArrowUp":
          focus = Math.min(count - 1, focus + 1);
          break;
        case "Home":
          focus = 0;
          break;
        case "End":
          focus = count - 1;
          break;
        case " ":
        case "Enter":
          select();
          break;
        default:
          return;
      }
      event.preventDefault();
      event.stopPropagation();
      // Publish the value and its spoken description together. An accessibility
      // client or keyboard context menu can inspect both before the next frame.
      hovered = -1;
      if (frame) cancelAnimationFrame(frame);
      draw(performance.now());
    }

    const unsubscribe = useEngineStore.subscribe((next, prev) => {
      if (next.signal !== prev.signal) return schedule();
      if (!level || kind === "input" || next.state?.[group] === prev.state?.[group]) return;
      if (next.state?.[group].some((strip, i) => strip.muted !== prev.state?.[group][i]?.muted))
        schedule();
    });
    const unroute = useRoutingStore.subscribe((next, prev) => {
      if (next.snapshot?.channel_sources !== prev.snapshot?.channel_sources) {
        if (kind === "channel") clearPeaks();
      }
    });
    const unmute = useMuteGroupsStore.subscribe(schedule);
    const observer = new ResizeObserver(resize);
    observer.observe(canvas);
    window.addEventListener("resize", resize);
    document.addEventListener("visibilitychange", schedule);
    canvas.addEventListener("pointermove", point);
    canvas.addEventListener("pointerleave", leave);
    canvas.addEventListener("focus", schedule);
    canvas.addEventListener("blur", leave);
    canvas.addEventListener("keydown", stepChannel);
    canvas.addEventListener("click", click);
    canvas.addEventListener(CLEAR_METER_PEAKS, clearPeaks);
    return () => {
      unsubscribe();
      unroute();
      unmute();
      observer.disconnect();
      window.removeEventListener("resize", resize);
      document.removeEventListener("visibilitychange", schedule);
      canvas.removeEventListener("pointermove", point);
      canvas.removeEventListener("pointerleave", leave);
      canvas.removeEventListener("focus", schedule);
      canvas.removeEventListener("blur", leave);
      canvas.removeEventListener("keydown", stepChannel);
      canvas.removeEventListener("click", click);
      canvas.removeEventListener(CLEAR_METER_PEAKS, clearPeaks);
      cancelAnimationFrame(frame);
      // WebKit can keep a detached node alive well past a screen change.
      // Give the backing store back now, even if the wrapper survives.
      canvas.width = canvas.height = 0;
    };
  }, [count, kind, level, tap, units]);

  return (
    <section className="screen-block meter-row" data-kind={kind}>
      <h3 className="screen-caption">
        {label}
        <span className="meter-identity truncate" ref={name} />
        <span ref={readout}>{units}</span>
      </h3>
      <div className="meter-grid">
        <div className="meter-axis">
          {scales[tap].map((tick) => (
            <span key={tick}>{tick}</span>
          ))}
        </div>
        <canvas
          ref={surface}
          role="slider"
          aria-label={label + " · Inspect " + kind}
          aria-description={
            kind === "input"
              ? "Use arrow keys to inspect inputs. Press Shift+F10 for assigned channels."
              : "Use arrow keys to inspect. Press Enter to select."
          }
          aria-valuemin={1}
          aria-valuemax={count}
          aria-valuenow={1}
          tabIndex={0}
          aria-haspopup="menu"
          data-meter-kind={kind}
          className="h-full w-full min-h-0 min-w-0 cursor-crosshair focus-visible:outline-1 focus-visible:outline-amber-300"
        />
      </div>
      <MeterNumbers kind={kind} count={count} />
    </section>
  );
}
