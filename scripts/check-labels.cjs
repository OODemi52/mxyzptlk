// Optional WebKit checks. As with bench-meters.cjs, only the local Tauri fixture receives commands.
const assert = require("node:assert/strict");
const { webkit } = require("playwright");
const { simulateMixer } = require("./bench-meters.cjs");

function installLabels() {
  document.addEventListener(
    "readystatechange",
    () => {
      const bridge = window.__TAURI_INTERNALS__;
      const invoke = bridge.invoke;
      let routing;
      window.edits = [];
      bridge.invoke = async (command, args) => {
        if (command.startsWith("set_") && !["set_rta_target", "set_meter_view"].includes(command))
          window.edits.push([command, args]);
        if (command === "get_routing_snapshot") {
          routing ??= await invoke(command, args);
          return structuredClone(routing);
        }
        if (command === "set_strip_label") {
          if (window.failWrite) throw new Error("Fixture rejected the label");
          const { target, changes } = args;
          const strips = target.kind === "channel" ? routing.channel_routes : routing.buses;
          Object.assign(strips[target.index], changes);
          return;
        }
        const result = await invoke(command, args);
        if (command === "get_audio_io_state")
          return {
            input_dropped_frames: 0,
            input_partial_samples: 0,
            input_stream_errors: 0,
            selected_input_device_id: "1",
            selected_output_device_id: "2",
            selected_monitor_device_id: null,
            input_error: null,
            output_error: null,
            ...result,
          };
        return result;
      };
    },
    { once: true },
  );
}

const button = (scope, name) => scope.getByRole("button", { name, exact: true });
const click = (scope, name) => button(scope, name).click();

async function checkLayout(shell) {
  const issues = await shell.evaluate((root) =>
    [...root.querySelectorAll("*")]
      .filter((element) => {
        if (!element.clientWidth || !element.clientHeight || element.tagName === "INPUT")
          return false;
        if (element.scrollWidth > element.clientWidth + 1) return true;
        return (
          !element.classList.contains("label-sections") &&
          element.scrollHeight > element.clientHeight + 1
        );
      })
      .map((element) => [element.tagName, element.className, element.textContent.slice(0, 25)]),
  );
  assert.deepEqual(issues, []);
}

async function exercise(page, url) {
  const errors = [];
  page.on("pageerror", (e) => errors.push(e.message));
  page.setDefaultTimeout(5500);
  await page.addInitScript(simulateMixer, 32);
  await page.addInitScript(installLabels);
  await page.goto(url);
  const screen = page.locator(".strip-editor");
  const name = screen.getByLabel("Strip name");
  const edits = () => page.evaluate(() => window.edits.splice(0));
  const expectLabel = async (kind, index, changes) =>
    assert.deepEqual(await edits(), [["set_strip_label", { target: { kind, index }, changes }]]);
  const open = async (label, action) => {
    await button(page, label + " actions").click({ button: "right" });
    await page.getByRole("menuitem", { name: action }).click();
    const dialog = page.getByRole("dialog");
    await dialog.getByLabel("Strip name").waitFor();
    return dialog;
  };

  await click(page, "SETUP");
  await page.getByRole("tab", { name: "Labels" }).click();
  await name.waitFor();
  assert.equal(await screen.locator(".strip-index button").count(), 48);
  assert.equal(await screen.locator(".label-colors button").count(), 24);
  assert.equal(await name.evaluate((input) => getComputedStyle(input).textTransform), "none");
  await name.fill("Pastor HH");
  await name.press("Enter");
  await expectLabel("channel", 0, { name: "Pastor HH" });
  await name.fill("Discard this");
  await name.press("Escape");
  await name.blur();
  assert.equal(await name.inputValue(), "Pastor HH");
  await click(screen, "CH 3 · Ch 3");
  await name.fill("Vox 3");
  await click(screen, "CH 1 · Pastor HH");
  await expectLabel("channel", 2, { name: "Vox 3" });
  assert.equal(await name.inputValue(), "Pastor HH");
  await button(screen, "CH 1 · Pastor HH").press("ArrowRight");
  await page.keyboard.press("Enter");
  assert.equal(await name.inputValue(), "Ch 2");
  assert.deepEqual(await edits(), []);
  await name.fill("  ");
  await name.press("Enter");
  await expectLabel("channel", 1, { name: "Channel 2" });
  await click(screen, "Mint");
  await expectLabel("channel", 1, { color: "Mint" });
  await click(screen, "Icon");
  assert.equal(await screen.locator(".label-glyphs button").count(), 72);
  const search = screen.getByLabel("Search strip icons");
  await search.fill("bGv");
  await search.press("Enter");
  await expectLabel("channel", 1, { icon: "Backing" });
  await search.press("Escape");
  assert.equal(await search.inputValue(), "");
  await click(screen, "No icon");
  await expectLabel("channel", 1, { icon: "None" });
  await click(screen, "Recent icon Backing");
  await expectLabel("channel", 1, { icon: "Backing" });

  for (const [width, height] of [
    [1200, 760],
    [1341, 760],
    [1440, 860],
    [1920, 1080],
    [2560, 1440],
  ]) {
    await page.setViewportSize({ width, height });
    await checkLayout(screen);
    await click(screen, "Color");
    await checkLayout(screen);
    await click(screen, "Icon");
  }

  await page.setViewportSize({ width: 1200, height: 760 });
  const dialog = await open("Channel 5", /Rename or change color/);
  await dialog.getByLabel("Strip name").fill("Keys L");
  await click(dialog, "Recent color Mint");
  await click(dialog, "Icon");
  await dialog.getByLabel("Search strip icons").fill("piano keys");
  await click(dialog, "Keys");
  await checkLayout(dialog);
  assert.deepEqual(await edits(), [], "The dialog only changes a preview until Save");
  await click(dialog, "Save");
  await dialog.waitFor({ state: "hidden" });
  await expectLabel("channel", 4, { name: "Keys L", color: "Mint", icon: "PianoKeys" });
  assert.match(await button(page, "Channel 5 actions").textContent(), /Keys L/);
  assert.equal(await name.inputValue(), "Channel 2", "The index did not follow a right-click");
  await open("Channel 5", /Choose icon/);
  await click(dialog, "No icon");
  await click(dialog, "Cancel");
  assert.deepEqual(await edits(), []);

  await click(page, "Buses 1-8");
  await open("Bus 4", /Choose icon/);
  await dialog.getByLabel("Search strip icons").fill("iem");
  await click(dialog, "In-ear");
  await click(dialog, "Color");
  await click(dialog, "Lilac");
  await page.evaluate(() => {
    window.failWrite = true;
  });
  await click(dialog, "Save");
  await dialog.getByRole("alert").waitFor();
  await expectLabel("bus", 3, { color: "Lilac", icon: "InEar" });
  await page.evaluate(() => {
    window.failWrite = false;
  });
  await dialog.getByLabel("Strip name").fill("iEM 2");
  await dialog.getByLabel("Strip name").press("Enter");
  await dialog.waitFor({ state: "hidden" });
  await expectLabel("bus", 3, { name: "iEM 2", color: "Lilac", icon: "InEar" });
  assert.match(await button(page, "Bus 4 actions").textContent(), /iEM 2/);
  assert.deepEqual(errors, []);
}

async function main() {
  const { preview } = await import("vite");
  const browser = await webkit.launch();
  let server;
  try {
    if (!process.argv.includes("--dev"))
      server = await preview({ preview: { host: "127.0.0.1", port: 0, strictPort: false } });
    const page = await browser.newPage({ viewport: { width: 1200, height: 760 } });
    await exercise(page, server?.resolvedUrls.local[0] ?? "http://127.0.0.1:1420");
    console.log("Strip labels passed at five window sizes, including channel and bus editing.");
  } finally {
    await server?.close();
    await browser.close();
  }
}

main().catch((error) => {
  console.error(error);
  process.exitCode = 1;
});
