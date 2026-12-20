import type { ProfileSummary } from "@/features/engine/types";
import { invokeTauri } from "./_client";

export function listProfiles(): Promise<ProfileSummary[]> {
  return invokeTauri("list_profiles", null);
}

export async function saveProfile(name: string, existing?: ProfileSummary | null): Promise<void> {
  await invokeTauri("save_profile", {
    name,
    createOnly: existing === null,
    expectedUpdatedAtEpochMs: existing?.updated_at_epoch_ms,
  });
}

export async function loadProfile(name: string, expectedUpdatedAtEpochMs?: number): Promise<void> {
  await invokeTauri("load_profile", { name, expectedUpdatedAtEpochMs });
}

export async function deleteProfile(
  name: string,
  expectedUpdatedAtEpochMs?: number,
): Promise<void> {
  await invokeTauri("delete_profile", { name, expectedUpdatedAtEpochMs });
}

export async function duplicateProfile(source: ProfileSummary, name: string): Promise<void> {
  await invokeTauri("duplicate_profile", { source, name });
}

export async function renameProfile(source: ProfileSummary, name: string): Promise<void> {
  await invokeTauri("rename_profile", { source, name });
}

export function importProfile(document: string, name: string | null = null): Promise<string> {
  return invokeTauri("import_profile", { document, name });
}

export function exportProfile(name: string, expectedUpdatedAtEpochMs?: number): Promise<string> {
  return invokeTauri("export_profile", { name, expectedUpdatedAtEpochMs });
}

export function openProfileExports(): Promise<void> {
  return invokeTauri("open_profile_exports", null);
}
