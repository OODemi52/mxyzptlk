import { useLayoutEffect, useRef } from "react";
import { useEngineStore } from "@/features/engine/stores/engine-store";
import {
  dbToIndex,
  dbToLitCount,
  defaultPalette,
  getZoneForDb,
  indexToDb,
  toDb,
} from "@/features/meter/utils/utils";
import { isChannelSourceActive } from "@/features/routing/source-patching";
import { useRoutingStore } from "@/features/routing/stores/routing-store";

const rows = [
  { tap: "input", label: "Pre-fader channels", scale: [0, -12, -24, -36, -48, -60] },
  { tap: "expander", label: "Gate reduction", scale: [0, -6, -12, -18] },
  { tap: "compressor", label: "Compressor reduction", scale: [0, -6, -12, -18, -24] },
] as const;
type Row = (typeof rows)[number];

function MeterRow({ row, count }: { row: Row; count: number }) {
  const surface = useRef<HTMLCanvasElement>(null);
  const readout = useRef<HTMLSpanElement>(null);
  const { tap, label, scale } = row;
  const input = tap === "input";
  const units = input ? "Peak · dBFS" : "dB";

  useLayoutEffect(() => {
    if (!surface.current || !readout.current || !count) return;
    const canvas = surface.current;
    const display = readout.current;
    const ctx = canvas.getContext("2d");
    if (!ctx) return;

    const segments = input ? 21 : 16;
    const range = Math.abs(scale[scale.length - 1]);
    const colors = Array.from({ length: segments }, (_, i) =>
      input
        ? defaultPalette[getZoneForDb(indexToDb(i, segments, -range, 0))].fill
        : defaultPalette.clip.fill,
    );
    const previous = new Int16Array(count).fill(-1);
    let frame = 0;
    let gap = 0;
    let pixel = 1;
    let focus = 0;
    let hovered = -1;
    let selected = -1;

    const draw = () => {
      frame = 0;
      const { state, signal } = useEngineStore.getState();
      const sources = useRoutingStore.getState().snapshot?.channel_sources;
      const step = (canvas.width + gap) / count;
      const height = (canvas.height + pixel) / segments;
      const inspected = hovered >= 0 ? hovered : document.activeElement === canvas ? focus : -1;
      let text = units;
      for (let i = 0; i < count; i++) {
        const active = isChannelSourceActive(sources?.[i], signal?.input);
        const sample =
          !active || !signal
            ? 0
            : input
              ? (signal.levels.channels[i]?.peak ?? 0)
              : (signal[tap].channels[i] ?? 0);
        if (i === inspected) {
          const value = input
            ? (sample > 0 ? (20 * Math.log10(sample)).toFixed(1) : "−∞") + " dBFS"
            : sample.toFixed(1) + " dB";
          text = "CH " + (i + 1) + " · " + (active ? value : "No input");
        }
        const muted = input && state?.channels[i]?.muted;
        const lit = input
          ? sample > 0
            ? 1 + dbToIndex(toDb(sample), segments)
            : 0
          : dbToLitCount(-sample, segments, 0, range);
        const key = muted ? lit + segments + 1 : lit;
        if (key === previous[i] && i !== selected && i !== inspected) continue;
        previous[i] = key;

        const x = Math.round(i * step);
        const width = Math.max(1, Math.round((i + 1) * step - gap) - x);
        ctx.clearRect(x, 0, width, canvas.height);
        for (let j = 0; j < segments; j++) {
          const line = input ? segments - j - 1 : j;
          const y = Math.round(line * height);
          ctx.fillStyle =
            j >= lit ? defaultPalette.unlit : muted ? defaultPalette.muted : colors[j];
          ctx.fillRect(x, y, width, Math.max(1, Math.round((line + 1) * height) - pixel - y));
        }
        if (i === inspected) {
          ctx.lineWidth = pixel;
          ctx.strokeStyle = "#ffffffc0";
          ctx.strokeRect(x + pixel / 2, pixel / 2, width - pixel, canvas.height - pixel);
        }
      }
      selected = inspected;
      if (display.textContent !== text) display.textContent = text;
      if (document.activeElement === canvas) {
        const channel = String(inspected + 1);
        if (canvas.getAttribute("aria-valuenow") !== channel)
          canvas.setAttribute("aria-valuenow", channel);
        if (canvas.getAttribute("aria-valuetext") !== text)
          canvas.setAttribute("aria-valuetext", text);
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
    function point(event: PointerEvent) {
      const x = (event.offsetX * canvas.width) / canvas.clientWidth;
      const column = Math.floor(((x + gap / 2) * count) / (canvas.width + gap));
      hovered = Math.min(count - 1, Math.max(0, column));
      focus = hovered;
      schedule();
    }
    function leave() {
      hovered = -1;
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
        default:
          return;
      }
      event.preventDefault();
      leave();
    }

    // Keep signal traffic out of React and ignore gain gestures. Paint a changed
    // column once per frame, without polling or rebuilding the tooltip tree.
    const unsubscribe = useEngineStore.subscribe((next, prev) => {
      if (next.signal !== prev.signal) return schedule();
      if (!input || next.state?.channels === prev.state?.channels) return;
      if (
        next.state?.channels.some((channel, i) => channel.muted !== prev.state?.channels[i]?.muted)
      )
        schedule();
    });
    const unroute = useRoutingStore.subscribe((next, prev) => {
      if (next.snapshot?.channel_sources !== prev.snapshot?.channel_sources) schedule();
    });
    const observer = new ResizeObserver(resize);
    observer.observe(canvas);
    window.addEventListener("resize", resize);
    document.addEventListener("visibilitychange", schedule);
    canvas.addEventListener("pointermove", point);
    canvas.addEventListener("pointerleave", leave);
    canvas.addEventListener("focus", schedule);
    canvas.addEventListener("blur", leave);
    canvas.addEventListener("keydown", stepChannel);
    return () => {
      unsubscribe();
      unroute();
      observer.disconnect();
      window.removeEventListener("resize", resize);
      document.removeEventListener("visibilitychange", schedule);
      canvas.removeEventListener("pointermove", point);
      canvas.removeEventListener("pointerleave", leave);
      canvas.removeEventListener("focus", schedule);
      canvas.removeEventListener("blur", leave);
      canvas.removeEventListener("keydown", stepChannel);
      cancelAnimationFrame(frame);
    };
  }, [count, input, scale, tap, units]);

  return (
    <section className="screen-block">
      <h3 className="screen-caption">
        {label}
        <span ref={readout}>{units}</span>
      </h3>
      <div className="meter-grid">
        <div className="meter-axis">
          {scale.map((tick) => (
            <span key={tick}>{tick}</span>
          ))}
        </div>
        <canvas
          ref={surface}
          role="slider"
          aria-label={label + " · Inspect channel"}
          aria-valuemin={1}
          aria-valuemax={count}
          aria-valuenow={1}
          tabIndex={0}
          className="h-full w-full min-h-0 min-w-0 cursor-crosshair focus-visible:outline-1 focus-visible:outline-amber-300"
        />
      </div>
      <div className="meter-grid meter-numbers">
        <span>CH</span>
        {Array.from({ length: count }, (_, i) => (
          <span key={i}>{i + 1}</span>
        ))}
      </div>
    </section>
  );
}

export function ConsoleMeters() {
  const count = useEngineStore((s) => s.state?.channels.length ?? 0);
  return (
    <div className="meter-page">
      {count > 0 && rows.map((row) => <MeterRow key={row.tap} row={row} count={count} />)}
    </div>
  );
}
