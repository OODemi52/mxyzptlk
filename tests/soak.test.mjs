import assert from "node:assert/strict";
import { execFileSync, spawnSync } from "node:child_process";
import { mkdtempSync, readFileSync, rmSync, writeFileSync } from "node:fs";
import { tmpdir } from "node:os";
import { join } from "node:path";
import test from "node:test";
import { fileURLToPath } from "node:url";

const script = fileURLToPath(new URL("../scripts/soak.sh", import.meta.url));

test("soak sampler records separate processes and never overwrites a report", { skip: process.platform === "win32" }, () => {
  const dir = mkdtempSync(join(tmpdir(), "mxyzptlk-soak-"));
  try {
    const report = join(dir, "rehearsal.csv");
    const env = { ...process.env, PATH: dir + ":" + process.env.PATH };
    writeFileSync(join(dir, "ps"), `#!/bin/sh
case "$3" in
  20) name=/Applications/Mxyzptlk.app/Contents/MacOS/mxyzptlk ;;
  30) name=/System/Library/com.apple.WebKit.WebContent ;;
  *) name=/Applications/Safari.app ;;
esac
if [ -n "$SIMULATE_LOSS" ] && [ "$3" = 30 ]; then
  if [ -f "$SIMULATE_LOSS" ]; then exit 1; fi
  touch "$SIMULATE_LOSS"
fi
echo "Mon Nov 2 10:03:04 2026 21920 2.1 $name"
`, { mode: 0o755 });
    const args = [script, "20", "30", report, "0"];
    execFileSync("sh", args, { env });
    const csv = readFileSync(report, "utf8");
    assert.match(csv, /,mixer,20,21920,2\.1,ok/);
    assert.match(csv, /,web,30,21920,2\.1,ok/);
    assert.equal(spawnSync("sh", args, { env }).status, 2);
    assert.equal(readFileSync(report, "utf8"), csv);
    assert.equal(spawnSync("sh", [script, "20", "40", report + ".wrong", "0"], { env }).status, 2);
    const lost = report + ".lost";
    assert.equal(spawnSync("sh", [script, "20", "30", lost, "0"], {
      env: { ...env, SIMULATE_LOSS: join(dir, "first-sample") },
    }).status, 1);
    assert.match(readFileSync(lost, "utf8"), /,web,30,,,process_lost/);
  } finally {
    rmSync(dir, { recursive: true, force: true });
  }
});
