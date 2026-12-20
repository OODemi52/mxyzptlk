import { useState } from "react";
import { ActionDialog } from "@/components/ui/actions/action-dialog";
import { closeDialog } from "@/components/ui/actions/menu";
import { acknowledge } from "@/features/status/feedback";
import { describeCommandError } from "@/features/status/stores/command-status-store";
import { applyEffectTone } from "@/services/api/effects";
import { applyProcessing } from "@/services/api/engine";
import { areWritesPaused, mixRevision } from "@/services/latest-write";
import { runMixTransaction } from "@/services/mix-transaction";
import { capture, type Capture } from "./capture";
import { differences } from "./diff";
import {
  type Preset,
  type PresetContext,
  type SavedPreset,
  type Stage,
  titles,
  stages,
  selectStages,
  scopeName,
  validName,
} from "./model";
import { savePreset, updatePresets, usePresets } from "./store";
import "./presets.css";

function ScopePicker({
  choices,
  selection,
  change,
}: {
  choices: Stage[];
  selection: Stage[];
  change: (selected: Stage[]) => void;
}) {
  return (
    <div role="group" aria-label="Processing sections" className="scope-picks">
      {choices.map((stage) => (
        <button
          type="button"
          key={stage}
          aria-pressed={selection.includes(stage)}
          onClick={() =>
            change(
              selection.includes(stage)
                ? selection.filter((k) => k !== stage)
                : [...selection, stage],
            )
          }
        >
          {titles[stage]}
        </button>
      ))}
    </div>
  );
}

function available(data: Preset["data"]) {
  return data.kind === "strip" ? stages.filter((k) => data.settings[k]) : [];
}

export function SavePreset({ preset, revision }: { preset: Preset; revision: number }) {
  const { data, name } = preset;
  const [text, setText] = useState("");
  const [error, setError] = useState("");
  const choices = available(data);
  const [picked, setPicked] = useState(choices);
  const enabled = validName(text.trim()) && (data.kind !== "strip" || picked.length > 0);
  return (
    <ActionDialog title="Save preset" detail={name + " · " + scopeName(data)}>
      <form
        onSubmit={(event) => {
          event.preventDefault();
          if (!enabled) return;
          if (areWritesPaused() || revision !== mixRevision()) {
            setError("The mix changed. Reopen this preset to capture current settings.");
            return;
          }
          const result = savePreset({
            name: text.trim(),
            data:
              data.kind === "strip"
                ? { kind: "strip", settings: selectStages(data.settings, picked) }
                : data,
          });
          if (result) {
            setError(result);
            return;
          }
          acknowledge("Saved " + text.trim());
          closeDialog();
        }}
      >
        <input
          className="w-full"
          aria-label="Preset name"
          placeholder="Preset name"
          data-initial-focus
          value={text}
          maxLength={56}
          onChange={(e) => {
            setText(e.target.value);
            setError("");
          }}
        />
        {choices.length > 1 && (
          <ScopePicker choices={choices} selection={picked} change={setPicked} />
        )}
        <p>
          Saved on this Mac.{" "}
          {data.kind === "strip"
            ? "Includes the selected processors and their bypass states. Faders, mute, pan and routing stay independent."
            : data.kind === "effect"
              ? "Includes tone settings only. The send bus, return level and bypass stay independent."
              : "Includes the live source assignments for all channels. Audio devices and hardware routing stay independent."}
        </p>
        {error && <p role="alert">{error}</p>}
        <footer>
          <button type="button" onClick={closeDialog}>
            Cancel
          </button>
          <button type="submit" className="primary" disabled={!enabled}>
            Save preset
          </button>
        </footer>
      </form>
    </ActionDialog>
  );
}

export function DeletePreset({ entry }: { entry: SavedPreset }) {
  const [error, setError] = useState("");
  return (
    <ActionDialog title="Delete preset?" detail={entry.name}>
      <p>This removes the saved settings from this Mac. The live mix stays as it is.</p>
      {error && <p role="alert">{error}</p>}
      <footer>
        <button onClick={closeDialog}>Cancel</button>
        <button
          className="preset-danger"
          disabled={!!error}
          onClick={() => {
            const { entries } = usePresets.getState();
            if (!entries.includes(entry)) {
              setError("This preset has already changed.");
              return;
            }
            const result = updatePresets(entries.filter((e) => e !== entry));
            if (result) {
              setError(result);
              return;
            }
            closeDialog();
            acknowledge("Deleted " + entry.name);
          }}
        >
          Delete preset
        </button>
      </footer>
    </ActionDialog>
  );
}

export function RecallPreset({
  ctx,
  preview,
  preset,
  revision,
}: {
  ctx: PresetContext;
  preview: Capture;
  preset: Preset;
  revision: number;
}) {
  const { name, data } = preset;
  const choices = available(data);
  const [picked, setPicked] = useState(choices);
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState("");
  const changes = differences(preview.data, data).filter(
    (row) => !row.stage || picked.includes(row.stage),
  );
  const apply = async () => {
    if (!changes.length || busy || error || areWritesPaused()) return;
    const stale = "The mix changed after preview. Reopen the preset to check it again.";
    setBusy(true);
    try {
      if (revision !== mixRevision()) throw new Error(stale);
      await runMixTransaction(async () => {
        if (JSON.stringify(capture(ctx)) !== JSON.stringify(preview)) throw new Error(stale);
        if (ctx.kind === "strip" && data.kind === "strip" && preview.data.kind === "strip") {
          await applyProcessing(
            { kind: ctx.target.kind, index: ctx.target.index },
            selectStages(preview.data.settings, picked),
            selectStages(data.settings, picked),
          );
        } else if (
          ctx.kind === "effect" &&
          data.kind === "effect" &&
          preview.slot?.kind === data.effect
        ) {
          await applyEffectTone(preview.slot, data);
        } else throw new Error(stale);
      });
      closeDialog();
      acknowledge("Applied " + name + " · " + preview.name);
    } catch (reason) {
      setBusy(false);
      setError(describeCommandError(reason));
    }
  };
  return (
    <ActionDialog title={"Review " + name} detail={"Destination · " + preview.name} busy={busy}>
      {choices.length > 1 && (
        <ScopePicker choices={choices} selection={picked} change={setPicked} />
      )}
      {preview.linked && <p>Linked pair {preview.linked}. Only the named strip will change.</p>}
      {preview.slot && (
        <p>
          Bus {preview.slot.settings.bus_index + 1} ·{" "}
          {preview.slot.settings.enabled ? "Return live" : "Bypassed"} ·{" "}
          {preview.slot.settings.return_gain_db.toFixed(1)} dB
        </p>
      )}
      {changes.length ? (
        <div className="preset-comparison" tabIndex={0}>
          <table className="link-review">
            <thead>
              <tr>
                <th>Control</th>
                <th>Now</th>
                <th>After</th>
              </tr>
            </thead>
            <tbody>
              {changes.map((row) => (
                <tr key={row.name} data-changed="true">
                  <th>{row.name}</th>
                  <td>{row.before}</td>
                  <td>{row.after}</td>
                </tr>
              ))}
            </tbody>
          </table>
        </div>
      ) : (
        <p>
          {data.kind === "strip" && !picked.length
            ? "Select a processor to review."
            : "The current settings already match."}
        </p>
      )}
      <p>
        {data.kind === "strip"
          ? "Processor changes can affect the live level. Trim, fader, mute, solo, pan and routing stay as set."
          : "Only the sound changes. The feed bus, level and bypass stay as set."}
      </p>
      {error && <p role="alert">{error}</p>}
      <footer>
        <button disabled={busy} onClick={closeDialog}>
          {error ? "Close" : "Cancel"}
        </button>
        <button
          disabled={busy || !changes.length || !!error}
          className="primary"
          onClick={() => void apply()}
        >
          {busy ? "Applying…" : "Apply changes"}
        </button>
      </footer>
    </ActionDialog>
  );
}

export function PresetMessage({ message }: { message: string }) {
  return (
    <ActionDialog title="Preset unavailable">
      <p>{message}</p>
      <footer>
        <button onClick={closeDialog}>Close</button>
      </footer>
    </ActionDialog>
  );
}
