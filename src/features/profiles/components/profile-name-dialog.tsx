import { useState } from "react";
import { ActionDialog } from "@/components/ui/actions/action-dialog";
import { closeDialog } from "@/components/ui/actions/menu";
import { describeCommandError } from "@/features/status/stores/command-status-store";
import { suggestCopyName } from "../names";

export function ProfileNameDialog({
  action,
  source,
  existing,
  onSave,
}: {
  action: "Duplicate" | "Rename";
  source: string;
  existing: ReadonlySet<string>;
  onSave: (name: string) => Promise<void>;
}) {
  const copy = action === "Duplicate";
  const [name, setName] = useState(() => (copy ? suggestCopyName(source, existing) : source));
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState("");
  const trimmed = name.trim();
  const unchanged = !copy && trimmed === source;
  const conflict = !unchanged && existing.has(trimmed);
  const disabled = busy || !trimmed || unchanged || conflict;

  const submit = async () => {
    if (disabled) return;
    setBusy(true);
    try {
      await onSave(trimmed);
      closeDialog();
    } catch (reason) {
      setBusy(false);
      setError(describeCommandError(reason));
    }
  };

  return (
    <ActionDialog
      title={`${action} “${source}”`}
      detail={
        copy
          ? "Copy the saved settings. Your current mix stays unchanged."
          : "The saved settings stay the same."
      }
      busy={busy}
    >
      <label className="grid gap-1">
        New profile name
        <input
          data-initial-focus
          value={name}
          maxLength={64}
          disabled={busy}
          autoComplete="off"
          spellCheck={false}
          onChange={(event) => {
            setName(event.target.value);
            setError("");
          }}
          onKeyDown={(event) => {
            if (!event.nativeEvent.isComposing && event.key === "Enter") {
              event.preventDefault();
              void submit();
            }
          }}
        />
      </label>
      {(conflict || error) && (
        <p role="alert">{conflict ? "Choose a name that isn’t already in use." : error}</p>
      )}
      <footer>
        <button type="button" onClick={closeDialog} disabled={busy}>
          Cancel
        </button>
        <button type="button" className="primary" disabled={disabled} onClick={() => void submit()}>
          {action}
        </button>
      </footer>
    </ActionDialog>
  );
}
