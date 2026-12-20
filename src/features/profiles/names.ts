// Leave room for a suffix within the input's maxLength without splitting
// a UTF-16 surrogate pair. Rust also checks the final name under the file lock.
export function suggestCopyName(source: string, existing: ReadonlySet<string>): string {
  for (let index = 1; ; index++) {
    const suffix = index === 1 ? " copy" : ` copy ${index}`;
    const base = source
      .slice(0, 64 - suffix.length)
      .replace(/[\uD800-\uDBFF]$/, "")
      .trimEnd();
    const candidate = base + suffix;
    if (!existing.has(candidate)) return candidate;
  }
}
