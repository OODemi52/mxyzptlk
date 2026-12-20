import { useLayoutEffect, useRef, useState } from "react";
import { AppSelect } from "@/components/ui/app-select";
import { LedButton } from "@/components/ui/button/led-button";
import { useEngineStore } from "@/features/engine/stores/engine-store";
import { formatHz } from "@/features/eq/response";
import { meterColumn } from "@/features/meter/inspection";
import {
  getBusDisplayName,
  getChannelDisplayName,
  getDefaultBusName,
  getDefaultChannelName,
} from "@/features/routing/strip-identity";
import { useRoutingStore } from "@/features/routing/stores/routing-store";
import {
  useSelectionStore,
  type SelectionTarget,
} from "@/features/selection/stores/selection-store";
import { analyzerBands, analyzerScale } from "./analyzer-scale";

const frequencies = [20, 50, 100, 200, 500, 1000, 2000, 5000, 10000, 20000];
const dbScale = [0, -10, -20, -30, -40, -50, -60, -70, -80];
type Style = "bars" | "trace";

function AnalyzerSource({ target }: { target: SelectionTarget }) {
  const routing = useRoutingStore((s) => s.snapshot);
  const select = useSelectionStore((s) => s.setSelectedTarget);
  const value = target.kind === "master" ? "master" : target.kind + "-" + target.index;
  const options = [
    { id: "master", name: "Main LR", target: { kind: "master" } as const },
    ...(routing?.channel_routes ?? []).map((route, index) => ({
      id: "channel-" + index,
      name:
        getChannelDisplayName(route, index) === getDefaultChannelName(index)
          ? getDefaultChannelName(index)
          : "CH " + (index + 1) + " · " + getChannelDisplayName(route, index),
      target: { kind: "channel", index } as const,
    })),
    ...(routing?.buses ?? []).map((bus, index) => ({
      id: "bus-" + index,
      name:
        getBusDisplayName(bus, index) === getDefaultBusName(index)
          ? getDefaultBusName(index)
          : "Bus " + (index + 1) + " · " + getBusDisplayName(bus, index),
      target: { kind: "bus", index } as const,
    })),
  ];
  return (
    <div className="analyzer-controls">
      <AppSelect
        ariaLabel="Analyzer source"
        className="min-w-0 flex-1"
        compact
        placeholder="Select strip"
        value={value}
        options={options.map(({ id, name }) => ({ id, label: name, textValue: name }))}
        onChange={(id) => {
          const option = options.find((option) => option.id === id);
          if (option) select(option.target);
        }}
      />
      <LedButton
        isToggle
        size="sm"
        led="amber"
        isLit={target.kind === "master"}
        onPress={() => select({ kind: "master" })}
      >
        Main LR
      </LedButton>
    </div>
  );
}

function AnalyzerPlot({
  target,
  mode,
  hold,
}: {
  target: SelectionTarget;
  mode: Style;
  hold: boolean;
}) {
  const canvasRef = useRef<HTMLCanvasElement>(null);
  const displayRef = useRef<HTMLSpanElement>(null);
  const rate = useEngineStore((s) => s.state?.configuration.sample_rate ?? 48000);
  const axis = analyzerScale(rate);
  const kind = target.kind;
  const index = target.kind === "master" ? 0 : target.index;

  useLayoutEffect(() => {
    if (!canvasRef.current || !displayRef.current) return;
    const canvas = canvasRef.current;
    const display = displayRef.current;
    const ctx = canvas.getContext("2d");
    if (!ctx) return;
    const scale = analyzerScale(rate);
    const held = new Float32Array(analyzerBands).fill(-80);
    let hover = -1;
    let focus = Math.floor(analyzerBands / 2);
    let fill: CanvasGradient;
    let pixel: number;
    let frame = 0;

    function draw() {
      frame = 0;
      if (!ctx || document.hidden || !canvas.width || !canvas.height) return;
      const { width, height } = canvas;
      const step = width / analyzerBands;
      const spectrum = useEngineStore.getState().signal?.rta;
      const bins =
        spectrum?.target.kind === kind &&
        spectrum.target.index === index &&
        spectrum.bins.length === analyzerBands
          ? spectrum.bins
          : null;
      const cursor = hover >= 0 ? hover : document.activeElement === canvas ? focus : -1;
      let strongest = 0;
      ctx.clearRect(0, 0, width, height);

      const y = (db: number) => height * Math.min(1, Math.max(0, -db / 80));
      if (bins) {
        ctx.fillStyle = fill;
        if (mode === "trace") {
          ctx.beginPath();
          ctx.moveTo(0, y(bins[0]));
        }
        for (let i = 0; i < analyzerBands; i++) {
          const db = bins[i];
          if (db > bins[strongest]) strongest = i;
          if (hold) held[i] = Math.max(held[i], db);
          if (mode === "bars") {
            const x = Math.round(i * step);
            const top = Math.round(y(db));
            ctx.fillRect(x, top, Math.max(1, Math.round((i + 1) * step) - x - pixel), height - top);
          } else {
            ctx.lineTo((i + 0.5) * step, y(db));
          }
        }
        if (mode === "trace") {
          ctx.lineTo(width, y(bins[analyzerBands - 1]));
          ctx.strokeStyle = "#82d5fb";
          ctx.lineWidth = pixel * 1.6;
          ctx.stroke();
          ctx.lineTo(width, height);
          ctx.lineTo(0, height);
          ctx.globalAlpha = 0.35;
          ctx.fill();
          ctx.globalAlpha = 1;
        }
        if (hold) {
          ctx.fillStyle = "#f9d58e";
          for (let i = 0; i < held.length; i++) {
            if (held[i] > -80) ctx.fillRect(i * step, y(held[i]), step - pixel, 1.5 * pixel);
          }
        }
      }
      if (cursor >= 0) {
        ctx.fillStyle = "#ffffff26";
        ctx.fillRect(cursor * step, 0, step, height);
        ctx.fillStyle = "#ffffffbd";
        ctx.fillRect((cursor + 0.5) * step, 0, pixel, height);
      }
      const band = cursor < 0 ? strongest : cursor;
      const db = bins?.[band];
      const value = db === undefined ? "—" : db <= -80 ? "≤ −80" : db.toFixed(1);
      const text =
        cursor < 0 && (db === undefined || db <= -80)
          ? db === undefined
            ? "Waiting for signal"
            : "Below −80 dBFS"
          : (cursor < 0 ? "Peak · " : "") + formatHz(scale.center(band)) + " · " + value + " dBFS";
      if (text !== display.textContent) display.textContent = text;
      if (document.activeElement === canvas) {
        canvas.setAttribute("aria-valuenow", String(band + 1));
        canvas.setAttribute("aria-valuetext", text);
      }
    }
    function schedule() {
      if (!frame && !document.hidden) frame = requestAnimationFrame(draw);
    }
    function resize() {
      if (!ctx) return;
      pixel = window.devicePixelRatio || 1;
      canvas.width = Math.round(canvas.clientWidth * pixel);
      canvas.height = Math.round(canvas.clientHeight * pixel);
      fill = ctx.createLinearGradient(0, canvas.height, 0, 0);
      fill.addColorStop(0, "#336d9f");
      fill.addColorStop(0.42, "#51b7c2");
      fill.addColorStop(0.68, "#76d790");
      fill.addColorStop(0.83, "#f5bc50");
      fill.addColorStop(1, "#ff6f61");
      schedule();
    }
    function point(event: PointerEvent) {
      const band = meterColumn(event.offsetX, canvas.clientWidth, 0, analyzerBands);
      if (band === hover) return;
      hover = band;
      focus = band;
      schedule();
    }
    function leave() {
      hover = -1;
      schedule();
    }
    function move(event: KeyboardEvent) {
      switch (event.key) {
        case "ArrowLeft":
        case "ArrowDown":
          focus = Math.max(0, focus - 1);
          break;
        case "ArrowRight":
        case "ArrowUp":
          focus = Math.min(analyzerBands - 1, focus + 1);
          break;
        case "Home":
          focus = 0;
          break;
        case "End":
          focus = analyzerBands - 1;
          break;
        default:
          return;
      }
      event.preventDefault();
      event.stopPropagation();
      leave();
    }
    const observer = new ResizeObserver(resize);
    resize();
    observer.observe(canvas);
    const unsubscribe = useEngineStore.subscribe((next, previous) => {
      if (next.signal?.rta !== previous.signal?.rta) schedule();
    });
    document.addEventListener("visibilitychange", schedule);
    canvas.addEventListener("pointermove", point);
    canvas.addEventListener("pointerleave", leave);
    canvas.addEventListener("focus", schedule);
    canvas.addEventListener("blur", leave);
    canvas.addEventListener("keydown", move);
    return () => {
      unsubscribe();
      document.removeEventListener("visibilitychange", schedule);
      observer.disconnect();
      cancelAnimationFrame(frame);
      canvas.removeEventListener("pointermove", point);
      canvas.removeEventListener("pointerleave", leave);
      canvas.removeEventListener("focus", schedule);
      canvas.removeEventListener("blur", leave);
      canvas.removeEventListener("keydown", move);
      canvas.width = canvas.height = 0;
    };
  }, [kind, index, mode, hold, rate]);

  return (
    <div className="analyzer-plot screen-block">
      <div className="screen-caption">
        {kind === "master" ? "Post-limiter" : "Pre-fader"}
        <span ref={displayRef} className="normal-case">
          Waiting for signal
        </span>
      </div>
      <div className="analyzer-grid">
        {dbScale.map((db) => (
          <span className="analyzer-db" key={db} style={{ top: (-db / 80) * 100 + "%" }}>
            <span>{db}</span>
          </span>
        ))}
        {frequencies
          .filter((hz) => hz <= axis.maximum)
          .map((hz) => (
            <span
              className="analyzer-hz"
              key={hz}
              data-hz={hz}
              style={{ left: axis.position(hz) * 100 + "%" }}
            >
              <span>{hz >= 1000 ? hz / 1000 + "k" : hz}</span>
            </span>
          ))}
        <canvas
          ref={canvasRef}
          aria-label="Inspect spectrum"
          role="slider"
          aria-valuemin={1}
          aria-valuemax={analyzerBands}
          aria-valuenow={Math.floor(analyzerBands / 2) + 1}
          tabIndex={0}
        />
      </div>
    </div>
  );
}

export function Analyzer() {
  const target = useSelectionStore((s) => s.selectedTarget);
  const [mode, setMode] = useState<Style>("bars");
  const [hold, setHold] = useState(false);
  return (
    <div className="analyzer">
      <AnalyzerSource target={target} />
      <AnalyzerPlot target={target} mode={mode} hold={hold} />
      <div className="analyzer-controls">
        {(["bars", "trace"] as const).map((style) => (
          <LedButton
            key={style}
            size="sm"
            led="cyan"
            isToggle
            isLit={mode === style}
            onPress={() => setMode(style)}
          >
            {style === "bars" ? "Bars" : "Trace"}
          </LedButton>
        ))}
        <LedButton
          size="sm"
          led="amber"
          isLit={hold}
          isToggle
          onPress={() => setHold(!hold)}
          className="ml-auto"
        >
          Hold peaks
        </LedButton>
      </div>
    </div>
  );
}
