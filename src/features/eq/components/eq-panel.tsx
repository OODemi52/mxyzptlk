import { eqBandMenu } from "@/features/actions/processing-menu";
import { menuRef } from "@/components/ui/actions/menu";
import { useEffect, useRef, type PointerEvent } from "react";
import type { EqTarget } from "../types";
import { useEqUiStore } from "../stores/eq-ui-store";
import { BAND_MARKS, BAND_LABELS, BAND_COLORS } from "../constants";
import {
  frequencyAt,
  ratioAt,
  formatHz,
  hasGain,
  hasQ,
  gainY,
  EQ_MAX_GAIN,
  EQ_MIN_GAIN,
} from "../response";
import { editBand } from "../edit";
import { Spectrum } from "./spectrum";
import { EqCurve } from "./eq-curve";

const ticks = [
  20, 30, 40, 50, 60, 70, 80, 90, 100, 150, 200, 250, 300, 400, 500, 600, 700, 800, 900, 1000, 1500,
  2000, 3000, 4000, 5000, 6000, 7000, 8000, 9000, 10000, 15000, 20000,
];
const labels = [20, 50, 100, 200, 500, 1000, 2000, 5000, 10000, 20000];
function Handle({
  target,
  index,
  selected,
}: {
  target: EqTarget;
  index: number;
  selected: boolean;
}) {
  const band = target.bands[index];
  const select = useEqUiStore((s) => s.setSelectedBandIndex);
  const gain = hasGain(band.band_type);
  const freq = band.frequency_hz;
  const drag = useRef<{
    id: number;
    x: number;
    y: number;
    w: number;
    h: number;
    startHz: number;
    startDb: number;
    moved: boolean;
  } | null>(null);
  const pending = useRef<number | null>(null);
  function cancel() {
    if (pending.current !== null) cancelAnimationFrame(pending.current);
    pending.current = null;
    drag.current = null;
  }
  useEffect(() => cancel, []);
  function move(event: PointerEvent<HTMLButtonElement>, finish = false) {
    const d = drag.current;
    if (!d || event.pointerId !== d.id) return;
    const dx = event.clientX - d.x,
      dy = event.clientY - d.y;
    if (!d.moved && Math.hypot(dx, dy) < 3) {
      if (finish) cancel();
      return;
    }
    d.moved = true;
    const nextHz = frequencyAt(ratioAt(d.startHz) + dx / d.w);
    const nextGain = d.startDb - ((EQ_MAX_GAIN - EQ_MIN_GAIN) * dy) / d.h;
    if (pending.current !== null) cancelAnimationFrame(pending.current);
    const apply = () => {
      pending.current = null;
      editBand(target, index, {
        frequency_hz: nextHz,
        gain_db: gain ? nextGain : undefined,
        enabled: true,
      });
    };
    if (finish) {
      apply();
      drag.current = null;
    } else pending.current = requestAnimationFrame(apply);
  }
  const name = BAND_LABELS[index];
  return (
    <button
      type="button"
      className="eq-point"
      ref={menuRef(() => eqBandMenu(target, index))}
      data-gesture=""
      aria-pressed={selected}
      aria-label={
        name +
        " filter, " +
        formatHz(freq) +
        (gain ? ", " + band.gain_db.toFixed(1) + " dB" : "") +
        (band.enabled ? "" : ", bypassed")
      }
      data-on={band.enabled}
      data-cut={index === 0 || index === 5}
      data-gain={gain}
      style={{
        left: ratioAt(freq) * 100 + "%",
        top: (index === 0 || index === 5 ? 87 : gainY(gain ? band.gain_db : 0)) + "%",
        color: BAND_COLORS[index],
      }}
      title={name + " · Drag to adjust" + (hasQ(band.band_type) ? " · [ ] for Q" : "")}
      onFocus={() => select(index)}
      onClick={() => select(index)}
      onPointerDown={(e) => {
        if (e.button !== 0 || !e.isPrimary) return;
        const box = e.currentTarget.parentElement!.getBoundingClientRect();
        e.currentTarget.setPointerCapture(e.pointerId);
        select(index);
        drag.current = {
          id: e.pointerId,
          x: e.clientX,
          y: e.clientY,
          startHz: freq,
          startDb: band.gain_db,
          w: box.width,
          h: box.height,
          moved: false,
        };
      }}
      onPointerMove={(e) => move(e)}
      onPointerUp={(e) => move(e, true)}
      onPointerCancel={cancel}
      onLostPointerCapture={cancel}
      onKeyDown={(e) => {
        const dir = e.key === "ArrowLeft" || e.key === "ArrowDown" || e.key === "[" ? -1 : 1;
        if (e.key === "ArrowLeft" || e.key === "ArrowRight")
          editBand(target, index, {
            frequency_hz: freq * 2 ** (dir / (e.shiftKey ? 3 : 12)),
            enabled: true,
          });
        else if (gain && (e.key === "ArrowUp" || e.key === "ArrowDown"))
          editBand(target, index, {
            gain_db: band.gain_db + dir * (e.shiftKey ? 2 : 0.5),
            enabled: true,
          });
        else if (hasQ(band.band_type) && (e.key === "[" || e.key === "]"))
          editBand(target, index, { q: band.q + dir * 0.1 });
        else return;
        e.preventDefault();
      }}
    >
      <span>{BAND_MARKS[index]}</span>
    </button>
  );
}

export function EqPanel({ target, selected }: { target: EqTarget; selected: number }) {
  const analyzer = useEqUiStore((s) => s.analyzer);
  return (
    <div className="eq-scope">
      <div className="eq-plane">
        {analyzer && <Spectrum kind={target.kind} index={target.index} />}
        {ticks.map((hz) => (
          <i
            key={hz}
            className="eq-vertical"
            data-major={labels.includes(hz)}
            style={{ left: ratioAt(hz) * 100 + "%" }}
          >
            {labels.includes(hz) && (
              <span data-minor={[50, 200, 2000, 10000].includes(hz)}>
                {hz >= 1000 ? hz / 1000 + "k" : hz}
              </span>
            )}
          </i>
        ))}
        {[-20, -15, -10, -5, 0, 5, 10, 15, 20].map((db) => (
          <i
            key={db}
            className="eq-horizontal"
            data-zero={db === 0}
            style={{ top: gainY(db) + "%" }}
          >
            <span>{db > 0 ? "+" + db : db}</span>
            {analyzer && db % 10 === 0 && <span>{2 * db - 40}</span>}
          </i>
        ))}
        <EqCurve bands={target.bands} selected={selected} />
        {target.bands.map((_, index) => (
          <Handle key={index} target={target} index={index} selected={selected === index} />
        ))}
      </div>
    </div>
  );
}
