import assert from "node:assert/strict";
import test from "node:test";

import { loadModule } from "./helpers/load-module.mjs";

const { MAX_PROFILE_BYTES, isProfileNameConflict, readProfileFile } = await loadModule(
  new URL("../src/features/profiles/import.ts", import.meta.url),
);

test("profile imports reject oversized files before reading them", async () => {
  let reads = 0;
  await assert.rejects(
    readProfileFile({
      size: MAX_PROFILE_BYTES + 1,
      text: async () => {
        reads += 1;
        return "{}";
      },
    }),
    /no larger than 2 MiB/,
  );
  assert.equal(reads, 0);
  for (const size of [NaN, Infinity]) {
    await assert.rejects(readProfileFile({ size, text: async () => "{}" }), /no larger than 2 MiB/);
  }
});

test("profile imports reject empty files and retain JSON for backend validation", async () => {
  await assert.rejects(readProfileFile({ size: 0, text: async () => "" }), /empty/);
  const document = '{"version":1,"name":"Service"}';
  assert.equal(
    await readProfileFile({ size: document.length, text: async () => document }),
    document,
  );
});

test("profile size is bounded in UTF-8 bytes, not character count", async () => {
  await assert.rejects(
    readProfileFile({
      size: 2,
      text: async () => "é".repeat(MAX_PROFILE_BYTES / 2 + 1),
    }),
    /no larger than 2 MiB/,
  );
});

test("only a duplicate-name failure offers rename-and-import", () => {
  assert.equal(
    isProfileNameConflict('A profile named "Service" already exists. Choose a different name.'),
    true,
  );
  assert.equal(isProfileNameConflict("Invalid JSON: expected value."), false);
  assert.equal(isProfileNameConflict("Unsupported profile version."), false);
  assert.equal(isProfileNameConflict("A profile named Service could not be read."), false);
});

const { suggestCopyName } = await loadModule(
  new URL("../src/features/profiles/names.ts", import.meta.url),
);

test("duplicating a profile suggests the first available name and leaves the source intact", () => {
  const names = new Set(["Sunday", "Sunday copy", "Sunday copy 2", "Sunday copy 4"]);
  assert.equal(suggestCopyName("Sunday", names), "Sunday copy 3");
  assert.equal(suggestCopyName("Choir", names), "Choir copy");
  assert.equal(names.size, 4);
});

test("long duplicate names leave room for the suffix without cutting a Unicode character in half", () => {
  const name = "🎹".repeat(32);
  const first = suggestCopyName(name, new Set([name]));
  assert.equal(first, "🎹".repeat(29) + " copy");
  const second = suggestCopyName(name, new Set([name, first]));
  assert.equal(second, "🎹".repeat(28) + " copy 2");
  assert.ok(second.length <= 64);
});
