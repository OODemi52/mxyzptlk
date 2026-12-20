import type { ProfileSummary } from "@/features/engine/types";
import { invokeTauri } from "./_client";

export function listProfiles(): Promise<ProfileSummary[]> {
  return invokeTauri("list_profiles", null);
}

export async function saveProfile(name: string): Promise<void> {
  await invokeTauri("save_profile", { name });
}

export async function loadProfile(name: string): Promise<void> {
  await invokeTauri("load_profile", { name });
}

export async function deleteProfile(name: string): Promise<void> {
  await invokeTauri("delete_profile", { name });
}

export function importProfile(document: string, name: string | null = null): Promise<string> {
  return invokeTauri("import_profile", { document, name });
}

export function exportProfile(name: string): Promise<string> {
  return invokeTauri("export_profile", { name });
}

export function openProfileExports(): Promise<void> {
  return invokeTauri("open_profile_exports", null);
}
