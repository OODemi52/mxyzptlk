export const MAX_PROFILE_BYTES = 2 * 1024 * 1024;

export async function readProfileFile(file: Pick<File, "size" | "text">): Promise<string> {
  if (!Number.isFinite(file.size) || file.size > MAX_PROFILE_BYTES) {
    throw new Error("Choose a profile JSON file no larger than 2 MiB.");
  }
  if (file.size <= 0) throw new Error("The selected profile file is empty.");
  const document = await file.text();
  if (new TextEncoder().encode(document).byteLength > MAX_PROFILE_BYTES) {
    throw new Error("Choose a profile JSON file no larger than 2 MiB.");
  }
  // The backend validates the document version and every mixer value before
  // saving. Reading a file never applies it to the running mixer.
  return document;
}

export function isProfileNameConflict(message: string) {
  return message.includes("A profile named ") && message.includes(" already exists.");
}
