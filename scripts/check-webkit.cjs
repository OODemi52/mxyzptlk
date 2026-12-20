// Each suite owns its preview server and a fresh browser. Keep them sequential
// so audio simulations and meter timing from different tests never overlap.
const { spawnSync } = require("node:child_process");
const { readdirSync, existsSync } = require("node:fs");
const { join } = require("node:path");
const { webkit } = require("playwright");

if (!existsSync(webkit.executablePath())) {
  console.error("Run npx playwright install webkit first.");
  process.exit(1);
}
if (!existsSync(join(__dirname, "../dist/index.html"))) {
  console.error("Run npm run build before testing the production interface.");
  process.exit(1);
}

const suites = readdirSync(__dirname)
  .filter((name) => /^check-.*\.cjs$/.test(name) && name !== "check-webkit.cjs")
  .sort();
suites.push("bench-meters.cjs");
const failed = [];
for (const name of suites) {
  console.log("\nRunning " + name);
  const result = spawnSync(process.execPath, [join(__dirname, name)], {
    cwd: join(__dirname, ".."),
    stdio: "inherit",
    timeout: 180000,
  });
  if (result.status !== 0) {
    if (result.error) console.error(result.error);
    failed.push(name);
  }
}
console.log("\nWebKit suites passed " + (suites.length - failed.length) + "/" + suites.length);
if (failed.length) {
  console.error("Failed suites", failed);
  process.exitCode = 1;
}
