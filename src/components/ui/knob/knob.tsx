import { controls, type ControlId, type NumericInput } from "./control";
import { valueMenu } from "./value-actions";
import { menuRef, type ActionMenu } from "../actions/menu";
import { NumericReadout } from "./numeric-readout";
import { ControlScope, useControlValidity } from "./context";
import { useContext, useEffect, useMemo, useRef } from "react";
import type { KeyboardEvent, PointerEvent } from "react";

export type InputGainKnobProps = {
  control: ControlId;
  menu?: () => ActionMenu;
  detail?: string;
  reset?: number;
  value: number;
  min?: number;
  max?: number;
  step?: number;
  label?: string;
  isDisabled?: boolean;
  valueDisplay?: (value: number) => string;
  valueAriaDisplay?: (value: number) => string;
  onChange: (value: number) => void;
  editable?: boolean | NumericInput;
  tone?: "amber" | "green";
};

const MIN_ANGLE = -135;
const MAX_ANGLE = 135;
const DRAG_SENSITIVITY = 0.006;

const clamp = (value: number, min: number, max: number) => Math.min(max, Math.max(min, value));

function getPrecision(step: number) {
  const decimal = String(step).split(".")[1];
  return decimal?.length ?? 0;
}

export function InputGainKnob({
  control,
  menu,
  detail: explicitDetail,
  reset,
  value,
  min = -24,
  max = 24,
  step = 0.5,
  label = "Gain",
  isDisabled = false,
  valueDisplay,
  valueAriaDisplay,
  onChange,
  editable = true,
  tone = "amber",
}: InputGainKnobProps) {
  const scope = useContext(ControlScope);
  const detail = explicitDetail ?? scope;
  const dragRef = useRef<{
    pointerId: number;
    startX: number;
    startY: number;
    startValue: number;
    range: number;
  } | null>(null);
  const queuedValueRef = useRef<number | null>(null);
  const frameRef = useRef<number | null>(null);

  const roundToStep = useMemo(() => {
    const precision = getPrecision(step);
    return (raw: number) => {
      const rounded = Math.round(raw / step) * step;
      return Number(clamp(rounded, min, max).toFixed(precision));
    };
  }, [max, min, step]);

  // Coarse drag steps must not alter a value from a preset or typed entry.
  const displayValue = clamp(value, min, max);
  const range = Math.max(max - min, step);
  const normalized = clamp((displayValue - min) / range, 0, 1);
  const angle = MIN_ANGLE + normalized * (MAX_ANGLE - MIN_ANGLE);
  const displayText = valueDisplay ? valueDisplay(displayValue) : `${displayValue.toFixed(1)} dB`;
  const ariaDisplayText = valueAriaDisplay ? valueAriaDisplay(displayValue) : displayText;

  const flushChange = () => {
    if (frameRef.current !== null) {
      cancelAnimationFrame(frameRef.current);
      frameRef.current = null;
    }
    const queued = queuedValueRef.current;
    queuedValueRef.current = null;
    if (queued !== null && !isDisabled) {
      onChange(queued);
    }
  };

  const queueChange = (next: number) => {
    if (isDisabled) {
      return;
    }
    queuedValueRef.current = roundToStep(next);
    if (frameRef.current === null) {
      frameRef.current = requestAnimationFrame(() => {
        frameRef.current = null;
        const queued = queuedValueRef.current;
        queuedValueRef.current = null;
        if (queued !== null) {
          onChange(queued);
        }
      });
    }
  };

  useEffect(
    () => () => {
      if (frameRef.current !== null) {
        cancelAnimationFrame(frameRef.current);
      }
    },
    [],
  );

  const handlePointerDown = (event: PointerEvent<HTMLDivElement>) => {
    if (isDisabled || event.button !== 0 || event.ctrlKey || !event.isPrimary) {
      return;
    }
    event.preventDefault();
    event.currentTarget.focus();
    event.currentTarget.setPointerCapture(event.pointerId);
    dragRef.current = {
      pointerId: event.pointerId,
      startX: event.clientX,
      startY: event.clientY,
      startValue: displayValue,
      range,
    };
  };

  const handlePointerMove = (event: PointerEvent<HTMLDivElement>) => {
    const drag = dragRef.current;
    if (!drag || drag.pointerId !== event.pointerId || isDisabled) {
      return;
    }
    const movement = event.clientX - drag.startX + (drag.startY - event.clientY);
    queueChange(drag.startValue + movement * drag.range * DRAG_SENSITIVITY);
  };

  const finishPointer = (event: PointerEvent<HTMLDivElement>) => {
    if (dragRef.current?.pointerId !== event.pointerId) {
      return;
    }
    if (event.currentTarget.hasPointerCapture(event.pointerId)) {
      event.currentTarget.releasePointerCapture(event.pointerId);
    }
    dragRef.current = null;
    flushChange();
  };

  const handleKeyDown = (event: KeyboardEvent<HTMLDivElement>) => {
    if (isDisabled) {
      return;
    }
    let next: number | null = null;
    if (event.key === "ArrowUp" || event.key === "ArrowRight") {
      next = displayValue + step;
    } else if (event.key === "ArrowDown" || event.key === "ArrowLeft") {
      next = displayValue - step;
    } else if (event.key === "PageUp") {
      next = displayValue + step * 10;
    } else if (event.key === "PageDown") {
      next = displayValue - step * 10;
    } else if (event.key === "Home") {
      next = min;
    } else if (event.key === "End") {
      next = max;
    }
    if (next !== null) {
      event.preventDefault();
      onChange(roundToStep(next));
    }
  };

  const info = controls[control];
  const scale = info.unit === "%" || control === "pan" ? 100 : 1;
  const entry =
    typeof editable === "object"
      ? editable
      : {
          min: min * scale,
          max: max * scale,
          value: value * scale,
          commit: (v: number) => onChange(clamp(v / scale, min, max)),
        };
  const capture = useControlValidity(control, info.name, detail, entry, isDisabled);
  const build =
    menu ??
    (() =>
      valueMenu({
        id: control,
        entry,
        label: info.name,
        disabled: isDisabled,
        detail,
        reset,
        valid: capture(),
      }));

  const markerClass =
    tone === "green"
      ? "bg-[#6ddc7e] shadow-[0_0_6px_rgba(109,220,126,0.6)]"
      : "bg-[#f0a930] shadow-[0_0_6px_rgba(240,169,48,0.6)]";

  return (
    <div
      ref={menuRef(build)}
      data-control={control}
      className={["encoder flex flex-col items-center gap-1", isDisabled ? "opacity-60" : ""].join(
        " ",
      )}
    >
      <div
        data-tip-label={scope ? "" : undefined}
        className="text-[0.55rem] font-semibold uppercase tracking-[0.3em] text-ink-muted"
      >
        {label}
      </div>
      <div
        role="slider"
        tabIndex={isDisabled ? -1 : 0}
        aria-label={`${label} control`}
        aria-disabled={isDisabled}
        aria-valuemin={min}
        aria-valuemax={max}
        aria-valuenow={displayValue}
        aria-valuetext={ariaDisplayText}
        onPointerDown={handlePointerDown}
        onPointerMove={handlePointerMove}
        onPointerUp={finishPointer}
        onPointerCancel={finishPointer}
        onKeyDown={handleKeyDown}
        className={[
          "dial group relative h-11 w-11 touch-none rounded-full outline-none focus-visible:ring-2 focus-visible:ring-amber-300/60",
          isDisabled ? "pointer-events-none" : "cursor-ns-resize",
        ].join(" ")}
      >
        <svg viewBox="0 0 52 52" className="dial-arc" aria-hidden="true">
          <g transform="rotate(135 26 26)" fill="none" strokeWidth="2.2" strokeLinecap="round">
            <circle
              cx="26"
              cy="26"
              r="24"
              pathLength="100"
              stroke="#3c404a"
              strokeDasharray="75 100"
            />
            <circle
              cx="26"
              cy="26"
              r="24"
              pathLength="100"
              stroke={tone === "green" ? "#6ddc9d" : "var(--accent)"}
              strokeDasharray={`${normalized * 75} 100`}
            />
          </g>
        </svg>
        <div className="absolute inset-0 rounded-full bg-panel-soft shadow-[0_6px_14px_rgba(0,0,0,0.45)] transition-colors group-hover:bg-panel" />
        <div className="absolute inset-1 rounded-full bg-panel-strong shadow-[inset_0_1px_4px_rgba(0,0,0,0.45)]" />
        <div
          className="absolute inset-0 flex items-center justify-center"
          style={{ transform: `rotate(${angle}deg)` }}
        >
          <div className={`h-4 w-0.5 -translate-y-3 rounded-full ${markerClass}`} />
        </div>
      </div>
      {editable ? (
        <NumericReadout
          label={label}
          text={displayText}
          disabled={isDisabled}
          control={control}
          entry={entry}
          menu={build}
          detail={detail}
        />
      ) : (
        <div className="text-[0.6rem] text-ink-muted">{displayText}</div>
      )}
    </div>
  );
}
