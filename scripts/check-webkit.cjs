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

const all = readdirSync(__dirname)
  .filter((name) => /^check-.*\.cjs$/.test(name) && name !== "check-webkit.cjs")
  .sort();
all.push("bench-meters.cjs");
// The two independent hosted Macs can exercise alternate suites at the
// same time. Keep browsers sequential within a Mac for the input timings.
const part = process.env.MIXER_WEBKIT_PART;
if (part && part !== "1" && part !== "2") {
  console.error("MIXER_WEBKIT_PART must be 1 or 2. Leave it unset to run everything.");
  process.exit(1);
}
const suites = part ? all.filter((_, i) => i % 2 === Number(part) - 1) : all;
const failed = [];
for (const [index, name] of suites.entries()) {
  console.log("\nRunning " + name + " (" + (index + 1) + "/" + suites.length + ")");
  const started = Date.now();
  const result = spawnSync(process.execPath, [join(__dirname, name)], {
    cwd: join(__dirname, ".."),
    stdio: "inherit",
    timeout: process.env.CI ? 300000 : 180000,
  });
  if (result.status !== 0) {
    if (result.error) console.error(result.error);
    failed.push(name);
  }
  console.log(name + " finished in " + ((Date.now() - started) / 1000).toFixed(1) + "s");
}
console.log("\nWebKit suites passed " + (suites.length - failed.length) + "/" + suites.length);
if (failed.length) {
  console.error("Failed suites", failed);
  process.exitCode = 1;
}
