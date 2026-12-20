import { Button, Card } from "@heroui/react";
import { useQuery, useQueryClient } from "@tanstack/react-query";
import { useEffect, useMemo, useRef, useState } from "react";
import {
  CopyIcon,
  ExportIcon,
  FolderOpenIcon,
  PencilSimpleIcon,
  TrashIcon,
} from "@phosphor-icons/react/dist/ssr";

import { menuRef, showDialog, type ActionMenu } from "@/components/ui/actions/menu";
import {
  LibraryConfirmation,
  LibraryMenuButton,
} from "@/features/console/components/library-actions";
import type { ProfileSummary } from "@/features/engine/types";
import {
  deleteProfile,
  duplicateProfile,
  exportProfile,
  importProfile,
  listProfiles,
  loadProfile,
  openProfileExports,
  renameProfile,
  saveProfile,
} from "@/services/api/profiles";
import { runMixTransaction } from "@/services/mix-transaction";
import { useCommandStatusStore } from "@/features/status/stores/command-status-store";
import { isProfileNameConflict, readProfileFile } from "../import";
import { ProfileNameDialog } from "./profile-name-dialog";

const PROFILES_KEY = ["profiles"] as const;

function errorText(error: unknown): string {
  return error instanceof Error ? error.message : String(error);
}

export function ProfilesPage() {
  const client = useQueryClient();
  const {
    data = [],
    error: queryError,
    isLoading,
    refetch,
  } = useQuery({
    queryKey: PROFILES_KEY,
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
  const current = data.find((profile) => profile.name === selected);
  const unavailable = busy || !!pendingImport || !!queryError;

  const valid = (profile: ProfileSummary) => {
    const query = client.getQueryState<ProfileSummary[]>(PROFILES_KEY);
    return (
      mountedRef.current &&
      !busyRef.current &&
      !pendingImport &&
      query?.status === "success" &&
      !!query.data?.some(
        (item) =>
          item.name === profile.name && item.updated_at_epoch_ms === profile.updated_at_epoch_ms,
      )
    );
  };

  useEffect(() => {
    mountedRef.current = true;
    return () => {
      mountedRef.current = false;
    };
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
      void client.invalidateQueries({ queryKey: PROFILES_KEY });
    } finally {
      busyRef.current = false;
      if (mountedRef.current) setBusy(false);
    }
  };

  const handleSave = () => {
    const nextName = name.trim();
    if (!nextName || unavailable || isLoading) return;
    const existing = data.find((profile) => profile.name === nextName);
    const save = () =>
      void run(async () => {
        await runMixTransaction(() => saveProfile(nextName, existing ?? null));
        if (mountedRef.current) setSelected(nextName);
        await refetch();
      }, `Saved “${nextName}”.`);
    if (!existing) return save();
    showDialog(
      <LibraryConfirmation
        title={`Replace “${nextName}”?`}
        detail="The current mix will overwrite this saved profile."
        valid={() => valid(existing)}
        action="Replace"
        onConfirm={save}
      />,
    );
  };

  const handleLoad = (profile: ProfileSummary) => {
    showDialog(
      <LibraryConfirmation
        title={`Load “${profile.name}”?`}
        detail="This immediately replaces the active mix, routing, links and mute groups. Device choices stay in place."
        valid={() => valid(profile)}
        action="Load"
        onConfirm={() =>
          void run(async () => {
            await runMixTransaction(() => loadProfile(profile.name, profile.updated_at_epoch_ms));
            if (mountedRef.current) setSelected(profile.name);
          }, `Loaded “${profile.name}”.`)
        }
      />,
    );
  };

  const handleDelete = (profile: ProfileSummary) => {
    showDialog(
      <LibraryConfirmation
        title={`Delete “${profile.name}”?`}
        detail="This permanently removes the saved profile. The active mix and recordings stay unchanged."
        valid={() => valid(profile)}
        action="Delete"
        onConfirm={() =>
          void run(async () => {
            await deleteProfile(profile.name, profile.updated_at_epoch_ms);
            if (mountedRef.current && selected === profile.name) setSelected(null);
            await refetch();
          }, `Deleted “${profile.name}”.`)
        }
      />,
    );
  };

  const handleName = (profile: ProfileSummary, action: "Duplicate" | "Rename") => {
    showDialog(
      <ProfileNameDialog
        action={action}
        source={profile.name}
        existing={names}
        onSave={async (nextName) => {
          if (!valid(profile))
            throw new Error("This profile changed. Review the saved profiles and try again.");
          busyRef.current = true;
          setBusy(true);
          try {
            const save = action === "Duplicate" ? duplicateProfile : renameProfile;
            await save(profile, nextName);
            if (mountedRef.current) {
              setSelected(nextName);
              if (action === "Rename" && name.trim() === profile.name) setName(nextName);
              setActionError(null);
              setMessage(
                `${action === "Duplicate" ? "Copied" : "Renamed"} “${profile.name}” to “${nextName}”.`,
              );
            }
          } finally {
            await client.invalidateQueries({ queryKey: PROFILES_KEY });
            busyRef.current = false;
            if (mountedRef.current) setBusy(false);
          }
        }}
      />,
    );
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
      return `Imported “${importedName}”. The current mix stays unchanged until you load the profile.`;
    } catch (error) {
      if (isProfileNameConflict(errorText(error)) && mountedRef.current) {
        setPendingImport(document);
        throw new Error(
          `${errorText(error)} Enter a new profile name above, then choose Import as.`,
        );
      }
      throw error;
    }
  };

  const handleImportAs = () => {
    if (!pendingImport || !name.trim()) return;
    void run(() => completeImport(pendingImport, name.trim()));
  };

  const handleExport = (profile: ProfileSummary) => {
    void run(async () => {
      const path = await exportProfile(profile.name, profile.updated_at_epoch_ms);
      if (mountedRef.current) setExportPath(path);
      return `Exported saved profile “${profile.name}”.`;
    });
  };

  const profileMenu = (profile: ProfileSummary): ActionMenu => ({
    title: profile.name,
    detail: "Mix profile · " + new Date(profile.updated_at_epoch_ms).toLocaleString(),
    valid: () => valid(profile),
    items: [
      { label: "Load profile…", icon: FolderOpenIcon, run: () => handleLoad(profile) },
      {
        label: "Duplicate…",
        icon: CopyIcon,
        divider: true,
        run: () => handleName(profile, "Duplicate"),
      },
      { label: "Rename…", icon: PencilSimpleIcon, run: () => handleName(profile, "Rename") },
      { label: "Export saved JSON", icon: ExportIcon, run: () => handleExport(profile) },
      {
        label: "Delete profile…",
        icon: TrashIcon,
        divider: true,
        run: () => handleDelete(profile),
      },
    ],
  });

  return (
    <Card className="profile-library flex h-full min-h-0 w-full flex-col gap-3 overflow-auto bg-white/5 p-3">
      <div className="shrink-0">
        <h3 className="screen-caption">
          Saved profiles <span>{data.length}</span>
        </h3>
        <p className="mt-1 text-xs text-ink-muted">
          Save the mix, routing, links and mute groups. Import keeps the active mix unchanged.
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
          className="h-9 min-w-0 flex-1 rounded-md border border-zinc-700 bg-zinc-950 px-3 text-sm text-ink outline-none placeholder:text-zinc-400 focus:border-amber-300/70 focus:ring-2 focus:ring-amber-300/20"
          onChange={(event) => setName(event.target.value)}
          onKeyDown={(event) => {
            if (!event.nativeEvent.isComposing && event.key === "Enter") {
              if (pendingImport) handleImportAs();
              else handleSave();
            }
          }}
        />
        <Button
          size="sm"
          className="h-9 bg-amber-400 font-semibold text-black"
          isDisabled={busy || !name.trim() || (!pendingImport && (isLoading || !!queryError))}
          onPress={pendingImport ? handleImportAs : handleSave}
        >
          {pendingImport ? "Import as" : "Save"}
        </Button>
        {pendingImport && (
          <Button
            size="sm"
            variant="outline"
            className="h-9"
            isDisabled={busy}
            onPress={() => {
              setPendingImport(null);
              setActionError(null);
            }}
          >
            Cancel import
          </Button>
        )}
      </div>

      <div className="min-h-16 flex-1 overflow-auto rounded-lg border border-zinc-800 bg-zinc-950/55 p-1.5">
        {isLoading ? (
          <div className="p-3 text-sm text-ink-muted">Loading profiles…</div>
        ) : data.length === 0 ? (
          <div className="p-3 text-sm text-ink-muted">No named profiles yet.</div>
        ) : (
          <div className="grid gap-1">
            {data.map((profile) => {
              const isSelected = selected === profile.name;
              return (
                <div
                  key={profile.name}
                  className="profile-row"
                  data-selected={isSelected}
                  ref={menuRef(() => (unavailable ? null : profileMenu(profile)))}
                >
                  <button
                    type="button"
                    aria-pressed={isSelected}
                    disabled={busy}
                    title={profile.name}
                    aria-label={profile.name}
                    onClick={() => setSelected(profile.name)}
                  >
                    <span className="truncate">{profile.name}</span>
                    <span>{new Date(profile.updated_at_epoch_ms).toLocaleString()}</span>
                  </button>
                  <LibraryMenuButton
                    name={profile.name}
                    disabled={unavailable}
                    build={() => profileMenu(profile)}
                  />
                </div>
              );
            })}
          </div>
        )}
      </div>

      <div className="profile-actions">
        <Button
          size="sm"
          className="bg-emerald-500 font-semibold text-black"
          isDisabled={unavailable || !current}
          onPress={() => {
            if (current) handleLoad(current);
          }}
        >
          Load selected
        </Button>
        <Button
          size="sm"
          variant="outline"
          className="border-red-400/35 text-red-200"
          isDisabled={unavailable || !current}
          onPress={() => {
            if (current) handleDelete(current);
          }}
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
          size="sm"
          variant="outline"
          isDisabled={busy || !!pendingImport}
          onPress={() => fileInput.current?.click()}
        >
          Import JSON
        </Button>
        <Button
          size="sm"
          variant="outline"
          isDisabled={unavailable || !current}
          onPress={() => {
            if (current) handleExport(current);
          }}
        >
          Export selected
        </Button>
        <Button
          size="sm"
          variant="outline"
          isDisabled={busy || !!pendingImport}
          onPress={() => {
            void run(openProfileExports, "Opened profile exports folder.");
          }}
        >
          Open exports
        </Button>
      </div>
      {exportPath && (
        <p className="shrink-0 break-all text-[0.65rem] text-ink-muted">
          Exported JSON: {exportPath}
        </p>
      )}
      {(actionError || queryError || message) && (
        <div
          className="shrink-0 break-words text-xs"
          role={actionError || queryError ? "alert" : "status"}
        >
          {actionError || queryError ? (
            <span className="text-red-300">{actionError ?? errorText(queryError)}</span>
          ) : message ? (
            <span className="text-emerald-300">{message}</span>
          ) : null}
        </div>
      )}
    </Card>
  );
}
