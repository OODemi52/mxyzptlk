import { inputPresetMenu } from "@/features/actions/utility-menu";
import { useLayoutEffect, useRef, type KeyboardEvent } from "react";
import { menuRef } from "@/components/ui/actions/menu";
import { AppSelect } from "@/components/ui/app-select";
import { LedButton } from "@/components/ui/button/led-button";
import { useInputDeviceStore } from "@/features/audio-devices/stores/input-device-store";
import { useEngineStore } from "@/features/engine/stores/engine-store";
import { observeSignal } from "@/features/meter/utils/signal-frame";
import { normalizeDb, toDb } from "@/features/meter/utils/utils";
import { usePlaybackStatus } from "@/features/recording/hooks/use-playback-status";
import { inspectPatch, patchInputs, sourceIndex } from "@/features/routing/input-patch";
import { getChannelSourceLabel } from "@/features/routing/source-patching";
import { getStripColorTokens } from "@/features/routing/strip-colors";
import { getChannelDisplayName } from "@/features/routing/strip-identity";
import type { ChannelRoute, ChannelSource, RoutingSnapshot } from "@/features/routing/types";
import { BANK_SIZE, BankKeys } from "../components/bank-keys";
import { useInputPatch } from "./use-input-patch";

type PatchInfo = ReturnType<typeof inspectPatch>;

function inputNavigation(event: KeyboardEvent<HTMLDivElement>) {
  if (!(event.target instanceof HTMLButtonElement)) return;
  const grid = event.currentTarget;
  const columns = getComputedStyle(grid).gridTemplateColumns.split(" ").length;
  const current = Number(event.target.dataset.input);
  const last = grid.childElementCount - 1;
  const moves: Record<string, number> = {
    ArrowLeft: current - 1,
    ArrowRight: current + 1,
    ArrowUp: current - columns,
    ArrowDown: current + columns,
    Home: 0,
    End: last,
  };
  const next = moves[event.key];
  if (next === undefined) return;
  event.preventDefault();
  event.stopPropagation();
  if (next >= 0 && next <= last) (grid.children[next] as HTMLButtonElement).focus();
}

function SourceGrid({
  count,
  selected,
  available,
  channel,
  users,
  assign,
}: {
  count: number;
  selected: number | null;
  available: number;
  channel: number;
  users: PatchInfo["users"];
  assign: (input: number | null) => void;
}) {
  const root = useRef<HTMLDivElement>(null);
  useLayoutEffect(() => {
    if (!root.current) return;
    const bars = root.current.querySelectorAll("i");
    const steps = new Int8Array(bars.length).fill(-1);
    return observeSignal((signal) => {
      const levels = signal?.details?.kind === "io" ? signal.details.inputs : null;
      bars.forEach((bar, index) => {
        const value = index < available ? levels?.[index] : 0;
        const step = value ? Math.round(normalizeDb(toDb(value)) * 24) : 0;
        if (step === steps[index]) return;
        steps[index] = step;
        bar.style.clipPath = "inset(0 " + Math.round(100 - (step / 24) * 100) + "% 0 0)";
      });
    });
  }, [count, available]);

  return (
    <div className="patch-source">
      <div className="screen-caption">
        <span>Input for CH {channel + 1}</span>
        <LedButton
          isToggle
          size="sm"
          isLit={selected === null}
          led="amber"
          aria-label={"Stage Off for channel " + (channel + 1)}
          onPress={() => assign(null)}
        >
          Off
        </LedButton>
      </div>
      <div
        className="source-grid"
        ref={root}
        role="group"
        aria-label="Input sources"
        onKeyDown={inputNavigation}
      >
        {Array.from({ length: count }, (_, index) => {
          const used = users.get(index) ?? [];
          const position = "Input " + (index + 1);
          const info =
            (index >= available ? "Unavailable · " : "") +
            (used.length ? "CH " + used.map((i) => i + 1).join(", ") : "Unassigned");
          return (
            <button
              type="button"
              key={index}
              data-input={index}
              data-available={index < available}
              data-shared={used.length > 1}
              aria-pressed={selected === index}
              title={position + " · " + info}
              aria-label={position}
              aria-description={info}
              onClick={() => assign(index)}
              tabIndex={(selected !== null && selected < count ? selected : 0) === index ? 0 : -1}
            >
              {index + 1}
              {used.length > 1 && <small aria-hidden="true">×{used.length}</small>}
              <i aria-hidden="true" />
            </button>
          );
        })}
      </div>
    </div>
  );
}

function PatchReview({
  info,
  available,
  routes,
  original,
  sources,
  back,
  pending,
  apply,
}: {
  info: PatchInfo;
  available: number;
  routes: ChannelRoute[];
  original: ChannelSource[];
  sources: ChannelSource[];
  back: () => void;
  pending: boolean;
  apply: () => void;
}) {
  const heading = useRef<HTMLHeadingElement>(null);
  useLayoutEffect(() => {
    heading.current?.focus();
  }, []);
  return (
    <div
      className="patch-review"
      onKeyDown={(e) => {
        if (e.key === "Escape" && !pending) back();
      }}
    >
      <h3 className="screen-caption" tabIndex={-1} ref={heading}>
        Review input patch
      </h3>
      <p>
        This changes the app’s live channel sources together. X32 routing and fader positions stay
        as set.
      </p>
      <ul aria-label="Proposed source changes" tabIndex={0}>
        {info.changes.map((index) => {
          const next = sourceIndex(sources[index]);
          const shared =
            next !== null ? (info.users.get(next) ?? []).filter((i) => i !== index) : [];
          const name = getChannelDisplayName(routes[index], index);
          return (
            <li key={index}>
              <span className="truncate" title={name}>
                CH {index + 1} · {name}
              </span>
              <span>{getChannelSourceLabel(original[index])}</span>
              <span>→</span>
              <strong>{getChannelSourceLabel(sources[index])}</strong>
              {next !== null && next >= available && (
                <small>Input unavailable · channel will be silent</small>
              )}
              {shared.length > 0 && (
                <small>Shared with CH {shared.map((i) => i + 1).join(", ")}</small>
              )}
            </li>
          );
        })}
      </ul>
      <div className="patch-actions">
        <LedButton size="sm" isLit led="amber" isDisabled={pending} onPress={apply}>
          {pending
            ? "Applying…"
            : "Apply " + info.changes.length + (info.changes.length === 1 ? " change" : " changes")}
        </LedButton>
        <LedButton size="sm" className="ml-auto" isDisabled={pending} onPress={back}>
          Back to patch
        </LedButton>
      </div>
    </div>
  );
}

export function InputPatch({
  snapshot,
  channel,
  select,
}: {
  snapshot: RoutingSnapshot;
  channel: number;
  select: (index: number) => void;
}) {
  const available = useEngineStore((s) =>
    s.signal?.input.connected ? s.signal.input.channels : 0,
  );
  const device = useInputDeviceStore((s) => s.selectedDeviceName);
  const { data: playback } = usePlaybackStatus();
  const reviewButton = useRef<HTMLButtonElement>(null);
  const { review, setReview, original, sources, stage, stale, pending, discard, applyChanges } =
    useInputPatch(snapshot.channel_sources);
  const info = inspectPatch(original, sources, available);
  const count = sources.length;
  const bank = Math.floor(channel / BANK_SIZE);
  const start = bank * BANK_SIZE;
  const size = Math.min(count - start, BANK_SIZE);
  const routes = snapshot.channel_routes;
  const reset = () => {
    setReview(false);
    discard();
  };
  const backToPatch = () => {
    setReview(false);
    // The panel and its original trigger remount after the review closes.
    requestAnimationFrame(() => reviewButton.current?.focus({ preventScroll: true }));
  };

  if (stale) {
    return (
      <div className="patch-stale" role="alert">
        <strong>The mixer changed while you were patching.</strong>
        <p>Discard this draft and start from the current inputs.</p>
        <LedButton size="sm" isLit led="amber" onPress={reset}>
          Discard draft
        </LedButton>
      </div>
    );
  }
  if (pending || (review && info.changes.length)) {
    return (
      <PatchReview
        info={info}
        routes={routes}
        available={available}
        original={original}
        sources={sources}
        pending={pending}
        back={backToPatch}
        apply={() => {
          setReview(false);
          applyChanges();
        }}
      />
    );
  }
  if (!count) return <p>No channels available.</p>;

  const setOne = (destination: number, input: number | null) => {
    select(destination);
    stage(patchInputs(sources, destination, input));
  };
  const inputName = playback?.active ? "Playback" : (device ?? "Input");
  return (
    <div className="patch-panel" ref={menuRef(inputPresetMenu)}>
      <div className="patch-controls">
        <span className="screen-caption">Channels</span>
        <BankKeys bank={bank} count={count} onChange={(next) => select(next * BANK_SIZE)} />
        <AppSelect
          ariaLabel={"Patch channels " + (start + 1) + " to " + (start + size)}
          placeholder={"Patch bank"}
          compact
          value={null}
          options={[
            ...Array.from({ length: Math.floor((count - size) / BANK_SIZE) + 1 }, (_, index) => {
              const first = index * BANK_SIZE;
              const text = "Inputs " + (first + 1) + "–" + (first + size);
              return { id: String(first), label: text, textValue: text };
            }),
            { id: "off", label: "All off", textValue: "All off" },
          ]}
          onChange={(id) => {
            if (id !== null)
              stage(patchInputs(sources, start, id === "off" ? null : Number(id), size));
          }}
        />
      </div>
      <div className="patch-editor">
        <div className="patch-channels" role="group" aria-label="Destination channels">
          {routes.slice(start, start + size).map((route, offset) => {
            const index = start + offset;
            const name = getChannelDisplayName(route, index);
            const next = sourceIndex(sources[index]);
            const prior = sourceIndex(original[index]);
            const shared = next !== null && (info.users.get(next)?.length ?? 0) > 1;
            const offline = next !== null && next >= available;
            const summary =
              getChannelSourceLabel(sources[index]) +
              (offline ? " · Unavailable" : "") +
              (shared ? " · Shared" : "");
            return (
              <button
                key={index}
                type="button"
                aria-pressed={channel === index}
                aria-label={"Channel " + (index + 1) + " · " + name}
                aria-description={summary}
                title={name + " · " + summary}
                data-changed={next !== prior}
                data-warning={offline || shared}
                onClick={() => select(index)}
                ref={menuRef(() => ({
                  title: "CH " + (index + 1) + " · " + name,
                  detail: summary + (next === prior ? "" : " · Staged"),
                  items: [
                    { label: "Select channel", run: () => select(index) },
                    {
                      label: "Stage Input " + (index + 1),
                      disabled: next === index,
                      run: () => setOne(index, index),
                    },
                    { label: "Stage Off", disabled: next === null, run: () => setOne(index, null) },
                    {
                      label: "Revert this channel",
                      disabled: next === prior,
                      run: () => setOne(index, prior),
                    },
                  ],
                }))}
              >
                <span
                  className="patch-index"
                  style={{ borderColor: getStripColorTokens(route.color).accent }}
                >
                  {index + 1}
                </span>
                <span className="truncate">{name}</span>
                <span className="patch-assignment">
                  {next !== prior && "→ "}
                  {next === null ? "Off" : "In " + (next + 1)}
                </span>
              </button>
            );
          })}
        </div>
        <SourceGrid
          count={count}
          selected={sourceIndex(sources[channel])}
          available={available}
          channel={channel}
          users={info.users}
          assign={(source) => setOne(channel, source)}
        />
      </div>
      <div className="patch-actions">
        <div className="patch-summary">
          <strong className="truncate">
            {inputName} · {available} inputs
          </strong>
          <span data-warning={!!(info.shared || info.unavailable)}>
            {[
              info.shared ? info.shared + " shared" : "",
              info.unavailable ? info.unavailable + " unavailable" : "",
            ]
              .filter(Boolean)
              .join(" · ") || (info.changes.length ? "Draft · not applied" : "Live assignment")}
          </span>
        </div>
        <LedButton size="sm" isDisabled={!info.changes.length} onPress={reset}>
          Discard
        </LedButton>
        <LedButton
          ref={reviewButton}
          size="sm"
          led="amber"
          isLit={!!info.changes.length}
          isDisabled={!info.changes.length}
          onPress={() => setReview(true)}
        >
          Review{info.changes.length ? " " + info.changes.length : ""}
        </LedButton>
      </div>
    </div>
  );
}
