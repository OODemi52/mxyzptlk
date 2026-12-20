import { useState } from "react";
import { ActionDialog } from "@/components/ui/actions/action-dialog";
import { closeDialog } from "@/components/ui/actions/menu";
import { mixRevision } from "@/services/latest-write";
import { topics } from "@/features/help/topics";
import { applyValue, type ControlSpec } from "./apply-value";
import { parseControl, controlRange, type ControlId } from "./control";

export function ControlGuide({ id }: { id: ControlId }) {
  const { title, what, tryIt } = topics[id];
  return (
    <ActionDialog title={title}>
      <p>{what}</p>
      <p className="pt-2">{tryIt}</p>
      <footer>
        <button onClick={closeDialog}>Close guide</button>
      </footer>
    </ActionDialog>
  );
}

export function ValueEditor({ spec, revision }: { spec: ControlSpec; revision: number }) {
  const { id, label, entry, detail } = spec;
  const [text, setText] = useState(String(Number(entry.value.toFixed(3))));
  const [cancelled, setCancelled] = useState(false);
  const number = parseControl(text, id, entry);
  return (
    <ActionDialog title={label} detail={detail}>
      <form
        onSubmit={async (event) => {
          event.preventDefault();
          if (number !== null && (await applyValue(spec, number, revision))) closeDialog();
          else if (revision !== mixRevision() || (spec.valid && !spec.valid())) setCancelled(true);
        }}
      >
        <input
          aria-label={label + " value"}
          data-initial-focus
          className="w-full"
          inputMode="decimal"
          value={text}
          aria-invalid={number === null}
          onChange={(event) => setText(event.target.value)}
        />
        <p className="text-xs">{controlRange(id, entry)}</p>
        {cancelled && (
          <p role="alert">The target changed. Reopen the control and check the value.</p>
        )}
        <footer>
          <button type="button" onClick={closeDialog}>
            Cancel
          </button>
          <button type="submit" className="primary" disabled={number === null || cancelled}>
            Apply
          </button>
        </footer>
      </form>
    </ActionDialog>
  );
}
