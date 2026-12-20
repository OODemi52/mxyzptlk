import { Button, Card } from "@heroui/react";
import { useQuery } from "@tanstack/react-query";
import { useEffect, useMemo, useRef, useState } from "react";

import {
  deleteProfile,
  exportProfile,
  importProfile,
  listProfiles,
  loadProfile,
  openProfileExports,
  saveProfile,
} from "@/services/api/profiles";
import { runMixTransaction } from "@/services/mix-transaction";
import { useCommandStatusStore } from "@/features/status/stores/command-status-store";
import { isProfileNameConflict, readProfileFile } from "../import";

function errorText(error: unknown): string {
  return error instanceof Error ? error.message : String(error);
}

export function ProfilesPage() {
  const { data = [], error: queryError, isLoading, refetch } = useQuery({
    queryKey: ["profiles"],
    queryFn: listProfiles,
  });
  const [name, setName] = useState("");
  const [selected, setSelected] = useState<string | null>(null);
  const [busy, setBusy] = useState(false);
  const busyRef = useRef(false);
  const mountedRef = useRef(true);
  const fileInput = useRef<HTMLInputElement>(null);
  const nameInput = useRef<HTMLInputElement>(null);
  const [pendingImport, setPendingImport] = useState<string | null>(null);
  const [exportPath, setExportPath] = useState<string | null>(null);
  const [message, setMessage] = useState<string | null>(null);
  const [actionError, setActionError] = useState<string | null>(null);
  const names = useMemo(() => new Set(data.map((profile) => profile.name)), [data]);

  useEffect(() => {
    mountedRef.current = true;
    return () => { mountedRef.current = false; };
  }, []);

  useEffect(() => {
    if (pendingImport && !busy) {
      nameInput.current?.focus();
      nameInput.current?.select();
    }
  }, [busy, pendingImport]);

  const run = async (action: () => Promise<string | void>, success?: string) => {
    if (busyRef.current) {
      return;
    }
    busyRef.current = true;
    setBusy(true);
    setActionError(null);
    setMessage(null);
    try {
      const result = await action();
      if (mountedRef.current) setMessage(result ?? success ?? null);
    } catch (error) {
      const message = errorText(error);
      if (mountedRef.current) setActionError(message);
      else useCommandStatusStore.getState().show(`Profiles: ${message}`);
    } finally {
      busyRef.current = false;
      if (mountedRef.current) setBusy(false);
    }
  };

  const handleSave = () => {
    const nextName = name.trim();
    if (!nextName) {
      setActionError("Enter a profile name first.");
      return;
    }
    if (
      names.has(nextName) &&
      !window.confirm(`Replace the existing “${nextName}” profile?`)
    ) {
      return;
    }
    void run(async () => {
      await runMixTransaction(() => saveProfile(nextName));
      if (mountedRef.current) setSelected(nextName);
      await refetch();
    }, `Saved “${nextName}”.`);
  };

  const handleLoad = () => {
    if (!selected) {
      return;
    }
    void run(async () => {
      await runMixTransaction(() => loadProfile(selected));
    }, `Loaded “${selected}”.`);
  };

  const handleDelete = () => {
    if (!selected || !window.confirm(`Delete the “${selected}” profile?`)) {
      return;
    }
    const deletedName = selected;
    void run(async () => {
      await deleteProfile(deletedName);
      if (mountedRef.current) setSelected(null);
      await refetch();
    }, `Deleted “${deletedName}”.`);
  };

  const completeImport = async (document: string, override: string | null) => {
    try {
      const importedName = await importProfile(document, override);
      if (mountedRef.current) {
        setSelected(importedName);
        setPendingImport(null);
        setName(importedName);
      }
      await refetch();
      return `Imported “${importedName}”. The current mix is unchanged; Load selected recalls it.`;
    } catch (error) {
      if (isProfileNameConflict(errorText(error)) && mountedRef.current) {
        setPendingImport(document);
        throw new Error(`${errorText(error)} Enter a new profile name above, then choose Import as.`);
      }
      throw error;
    }
  };

  const handleImportAs = () => {
    if (!pendingImport || !name.trim()) return;
    void run(() => completeImport(pendingImport, name.trim()));
  };

  const handleExport = () => {
    if (!selected) return;
    const exportedName = selected;
    void run(async () => {
      const path = await exportProfile(exportedName);
      if (mountedRef.current) setExportPath(path);
      return `Exported saved profile “${exportedName}”.`;
    });
  };

  return (
    <Card className="flex h-full min-h-0 w-full flex-col gap-3 overflow-hidden bg-white/5 p-3">
      <div className="shrink-0">
        <div className="text-xs font-semibold uppercase tracking-[0.22em] text-ink">
          Mix Profiles
        </div>
        <p className="mt-1 text-xs text-ink-muted">
          Save or recall the complete mixer, routing, linking, and mute-group setup.
          {" "}Import adds a saved profile without changing the current mix.
        </p>
      </div>

      <div className="flex shrink-0 gap-2">
        <input
          ref={nameInput}
          aria-label={pendingImport ? "New imported profile name" : "Profile name"}
          value={name}
          disabled={busy}
          maxLength={64}
          placeholder="Sunday service"
          className="h-9 min-w-0 flex-1 rounded-md border border-zinc-700 bg-zinc-950 px-3 text-sm text-ink outline-none placeholder:text-zinc-600 focus:border-amber-300/70 focus:ring-2 focus:ring-amber-300/20"
          onChange={(event) => setName(event.target.value)}
          onKeyDown={(event) => {
            if (event.key === "Enter") {
              if (pendingImport) handleImportAs();
              else handleSave();
            }
          }}
        />
        <Button
          size="sm"
          className="h-9 bg-amber-400 font-semibold text-black"
          isDisabled={busy || !name.trim()}
          onPress={pendingImport ? handleImportAs : handleSave}
        >
          {pendingImport ? "Import as" : "Save"}
        </Button>
        {pendingImport && <Button
          size="sm" variant="outline" className="h-9" isDisabled={busy}
          onPress={() => { setPendingImport(null); setActionError(null); }}
        >
          Cancel import
        </Button>}
      </div>

      <div className="min-h-0 flex-1 overflow-auto rounded-lg border border-zinc-800 bg-zinc-950/55 p-1.5">
        {isLoading ? (
          <div className="p-3 text-sm text-ink-muted">Loading profiles…</div>
        ) : data.length === 0 ? (
          <div className="p-3 text-sm text-ink-muted">No named profiles yet.</div>
        ) : (
          <div className="grid gap-1">
            {data.map((profile) => {
              const isSelected = selected === profile.name;
              return (
                <button
                  key={profile.name}
                  type="button"
                  className={`flex min-h-11 w-full items-center justify-between rounded-md border px-3 text-left outline-none transition-colors focus-visible:ring-2 focus-visible:ring-amber-300/70 ${
                    isSelected
                      ? "border-amber-400/55 bg-amber-400/12"
                      : "border-transparent hover:bg-white/5"
                  }`}
                  disabled={busy}
                  onClick={() => setSelected(profile.name)}
                >
                  <span className="min-w-0 truncate text-sm font-medium text-ink">
                    {profile.name}
                  </span>
                  <span className="ml-3 shrink-0 text-[0.62rem] text-ink-muted">
                    {new Date(profile.updated_at_epoch_ms).toLocaleString()}
                  </span>
                </button>
              );
            })}
          </div>
        )}
      </div>

      <div className="flex shrink-0 flex-wrap items-center gap-2">
        <Button
          size="sm"
          className="bg-emerald-500 font-semibold text-black"
          isDisabled={busy || !!pendingImport || !selected}
          onPress={handleLoad}
        >
          Load selected
        </Button>
        <Button
          size="sm"
          variant="outline"
          className="border-red-400/35 text-red-200"
          isDisabled={busy || !!pendingImport || !selected}
          onPress={handleDelete}
        >
          Delete
        </Button>
        <input
          ref={fileInput}
          type="file"
          accept=".json,application/json"
          className="hidden"
          aria-label="Import profile JSON"
          onChange={(event) => {
            const file = event.currentTarget.files?.[0];
            event.currentTarget.value = "";
            if (!file) return;
            void run(async () => completeImport(await readProfileFile(file), null));
          }}
        />
        <Button
          size="sm" variant="outline" isDisabled={busy || !!pendingImport}
          onPress={() => fileInput.current?.click()}
        >
          Import JSON
        </Button>
        <Button
          size="sm" variant="outline" isDisabled={busy || !!pendingImport || !selected}
          onPress={handleExport}
        >
          Export selected
        </Button>
        <Button
          size="sm" variant="outline" isDisabled={busy || !!pendingImport}
          onPress={() => { void run(openProfileExports, "Opened profile exports folder."); }}
        >
          Open exports
        </Button>
      </div>
      {exportPath && <p className="shrink-0 break-all text-[0.65rem] text-ink-muted">Exported JSON: {exportPath}</p>}
      {(actionError || queryError || message) && <div className="shrink-0 break-words text-xs" role={actionError || queryError ? "alert" : "status"}>
          {actionError || queryError ? (
            <span className="text-red-300">
              {actionError ?? errorText(queryError)}
            </span>
          ) : message ? (
            <span className="text-emerald-300">{message}</span>
          ) : null}
      </div>}
    </Card>
  );
}
