import { memo, useLayoutEffect, useRef } from "react";
import { useEngineStore } from "@/features/engine/stores/engine-store";
import type { EqTarget } from "../types";

// Signal packets update only this canvas. No React work or response math on audio ticks.
export const Spectrum = memo(function Spectrum({ kind, index }: Pick<EqTarget, "kind" | "index">) {
  const ref = useRef<HTMLCanvasElement>(null);
  useLayoutEffect(() => {
    const el = ref.current;
    const ctx = el?.getContext("2d");
    if (!el || !ctx) return;
    let frame = 0;
    let fill: CanvasGradient;
    const draw = () => {
      frame = 0;
      const data = useEngineStore.getState().signal?.rta;
      const { width, height } = el;
      ctx.clearRect(0, 0, width, height);
      if (!data || data.target.kind !== kind || data.target.index !== index || !data.bins.length)
        return;
      const step = width / data.bins.length;
      const y = (n: number) => height * Math.max(0, Math.min(1, -data.bins[n] / 80));
      ctx.beginPath();
      ctx.moveTo(0, y(0));
      for (let i = 0; i < data.bins.length - 1; i++) {
        const x = (i + 0.5) * step;
        ctx.bezierCurveTo(x + step * 0.39, y(i), x + step * 0.61, y(i + 1), x + step, y(i + 1));
      }
      ctx.lineTo(width, y(data.bins.length - 1));
      ctx.strokeStyle = "#68b9e69e";
      ctx.stroke();
      ctx.lineTo(width, height);
      ctx.lineTo(0, height);
      ctx.fillStyle = fill;
      ctx.fill();
    };
    const schedule = () => {
      if (!frame && !document.hidden) frame = requestAnimationFrame(draw);
    };
    const resize = () => {
      const dpr = window.devicePixelRatio || 1;
      el.width = Math.round(el.clientWidth * dpr);
      el.height = Math.round(el.clientHeight * dpr);
      ctx.lineWidth = dpr * 1.15;
      fill = ctx.createLinearGradient(0, 0, 0, el.height);
      fill.addColorStop(0, "#65d8ffc2");
      fill.addColorStop(0.55, "#3184ae78");
      fill.addColorStop(1, "#24698724");
      schedule();
    };
    const obs = new ResizeObserver(resize);
    obs.observe(el);
    const unsubscribe = useEngineStore.subscribe((next, last) => {
      if (next.signal?.rta !== last.signal?.rta) schedule();
    });
    document.addEventListener("visibilitychange", schedule);
    resize();
    return () => {
      unsubscribe();
      obs.disconnect();
      cancelAnimationFrame(frame);
      document.removeEventListener("visibilitychange", schedule);
      el.width = el.height = 0;
    };
  }, [index, kind]);
  return <canvas className="eq-spectrum" aria-hidden="true" ref={ref} />;
});
