// Optional WebKit checks against an in-memory mixer. No audio hardware is opened.
const assert = require("node:assert/strict");
const { webkit } = require("playwright");
const { simulateMixer } = require("./bench-meters.cjs");
const { review } = require("./review-prompt.cjs");

function installOverview(programRunning) {
  document.addEventListener(
    "readystatechange",
    () => {
      const bridge = window.__TAURI_INTERNALS__;
      const invoke = bridge.invoke;
      let routing;
      let delay;
      window.edits = [];
      window.view = "off";
      window.analyzer = { kind: "none", index: 0 };
      bridge.invoke = async (cmd, args) => {
        if (cmd === "set_meter_view") window.view = args.view;
        else if (cmd === "set_rta_target")
          window.analyzer = { kind: args.kind, index: args.index ?? 0 };
        else if (cmd.startsWith("set_") || cmd.startsWith("apply_") || cmd === "prepare_effect_bus")
          window.edits.push([cmd, args]);
        if (cmd === "set_effect_settings" && args.effect.kind === "delay")
          delay = args.effect.settings;
        if (cmd === "get_routing_snapshot") {
          if (!routing) {
            routing = await invoke(cmd, args);
            routing.channel_routes[0].sends[0].enabled = true;
            routing.channel_routes[0].sends[0].level = 0.25;
            routing.channel_routes[3].name = "Piano and tracks L";
            routing.buses[14].to_master = false;
            Object.assign(routing.channel_routes[3].sends[14], { enabled: true, level: 0.5 });
          }
          return structuredClone(routing);
        }
        if (cmd === "apply_input_patch") {
          if (window.conflict) {
            routing.channel_sources[0] = { kind: "off" };
            throw new Error("The live input patch changed.");
          }
          routing.channel_sources = structuredClone(args.sources);
        }
        if (cmd === "set_send_tap_point") {
          routing.channel_routes[args.channelIndex].sends[args.busIndex].tap_point = args.tapPoint;
        }
        if (cmd === "list_input_devices") return [{ id: "1", name: "X-USB" }];
        if (cmd === "list_output_devices")
          return [
            { id: "2", name: "External Headphones" },
            { id: "3", name: "USB Headset" },
          ];
        const value = await invoke(cmd, args);
        if (cmd === "get_linking_snapshot") value.channels[0] = value.channels[1] = true;
        if (cmd === "get_engine_state") {
          delay ??= { ...value.delay, enabled: true };
          value.delay = structuredClone(delay);
        }
        if (cmd === "get_audio_io_state")
          Object.assign(value, {
            selected_input_device_id: "1",
            selected_output_device_id: programRunning ? "2" : null,
            output_channels: programRunning ? 1 : null,
            monitor_channels: 2,
            output_status: programRunning ? "running" : "stopped",
            selected_monitor_device_id: "3",
            input_error: null,
            output_error: null,
            monitor_error: null,
            input_dropped_frames: 0,
            input_stream_errors: 0,
            input_partial_samples: 0,
            monitor_dropped_frames: 0,
            monitor_underflow_frames: 0,
            monitor_status: "running",
            monitor_sample_rate: 48000,
            output_sample_rate: 48000,
          });
        if (cmd === "get_signal_snapshot") {
          value.rta = {
            target: window.analyzer,
            bins:
              window.analyzer.kind === "none" ? [] : Array.from({ length: 48 }, (_, i) => -64 + i),
          };
          if (window.view === "io")
            value.details = {
              kind: "io",
              inputs: Array(32).fill(0.5),
              program: [0.25, 0.5],
              monitor: [0.125, 0.0625],
            };
          if (window.view === "fx")
            value.details = {
              kind: "fx",
              reverb: [0, 0],
              delay: delay?.enabled ? [0.125, 0.25] : [0, 0],
              chorus: [0, 0],
            };
        }
        return value;
      };
    },
    { once: true },
  );
}

const button = (root, name) => root.getByRole("button", { name, exact: true });
const press = (root, name) => button(root, name).click();
const tab = (screen, name) => screen.getByRole("tab", { name, exact: true }).click();
const edits = (page) => page.evaluate(() => window.edits.splice(0));
const view = (page, expected) => page.waitForFunction((target) => window.view === target, expected);
const analyzer = (page, kind, index = 0) =>
  page.waitForFunction(
    ([kind, index]) => window.analyzer.kind === kind && window.analyzer.index === index,
    [kind, index],
  );
async function contained(screen) {
  const clipped = await screen.evaluate((root) =>
    [
      ...root.querySelectorAll(
        '[role="tabpanel"], .screen-caption, .patch-controls, .peak-lane, .patch-actions, .source-grid, .rack-module, .rack-open, .rack-actions, .fx-tab, .fx-row',
      ),
    ]
      .filter(
        (element) =>
          element.clientHeight &&
          (element.scrollWidth > element.clientWidth + 1 ||
            element.scrollHeight > element.clientHeight + 1),
      )
      .map((element) => element.className),
  );
  assert.deepEqual(clipped, []);
}

async function checkMeters(page) {
  const screen = page.locator(".console-screen");
  await press(page, "METERS");
  const first = screen.locator("canvas[data-meter-kind]").first();
  await first.waitFor();
  await contained(screen);
  assert.equal(await screen.locator(".meter-page canvas").count(), 3);
  const { width } = await first.boundingBox();
  await first.click({ button: "right", position: { x: width - 1, y: 4 } });
  assert.match(await page.getByRole("menu").getAttribute("aria-label"), /^CH 32 /);
  await page.getByRole("menuitem", { name: "Clear peak holds" }).click();
  await first.focus();
  await page.keyboard.press("Home");
  await page.keyboard.press("ArrowRight");
  await page.keyboard.press("Enter");
  await screen.locator('.meter-numbers [data-selected="true"]').first().waitFor();
  assert.equal(
    await screen.locator('.meter-numbers [data-selected="true"]').first().textContent(),
    "2",
  );
  await tab(screen, "Buses");
  await contained(screen);
  await first.focus();
  await page.keyboard.press("End");
  await page.waitForFunction(() => document.activeElement.getAttribute("aria-valuenow") === "16");
  await page.keyboard.press("Shift+F10");
  assert.match(await page.getByRole("menu").getAttribute("aria-label"), /^BUS 16 /);
  await page.getByRole("menuitem", { name: "Open spectrum analyzer" }).click();
  await analyzer(page, "bus", 15);
  assert.equal(await screen.locator("canvas[data-meter-kind]").count(), 0);
  await press(screen, "Trace");
  await press(screen, "Hold peaks");
  await contained(screen);
  const plot = screen.getByRole("slider", { name: "Inspect spectrum" });
  await plot.focus();
  await page.keyboard.press("End");
  await page.waitForFunction(() => document.activeElement.getAttribute("aria-valuenow") === "48");
  assert.match(await plot.getAttribute("aria-valuetext"), /-17\.0 dBFS/);
  await press(screen, "Main LR");
  await analyzer(page, "master");
  await press(page, "MUTE GRP");
  await analyzer(page, "none");
  await press(page, "MUTE GRP");
  await analyzer(page, "master");
  await tab(screen, "Channels");
  await first.click({ button: "right", position: { x: 1, y: 5 } });
  await page.getByRole("menuitem", { name: "Open spectrum analyzer" }).click();
  await analyzer(page, "channel", 0);
  await tab(screen, "FX");
  await analyzer(page, "none");
  await view(page, "fx");
  await screen.getByText("-18.1", { exact: true }).waitFor();
  await contained(screen);
  await tab(screen, "I/O");
  await view(page, "io");
  await screen.getByText("-24.1", { exact: true }).waitFor();
  const raw = screen.locator('canvas[data-meter-kind="input"]');
  await raw.press("End");
  await raw.press("Shift+F10");
  await page.getByRole("menu", { name: "Input 32 · Before patch" }).waitFor();
  await page.getByRole("menuitem", { name: "Clear peak holds" }).click();
  const program = screen.getByRole("group", { name: "Program output meter" });
  await program
    .getByText(page.viewportSize().width > 1200 ? "Mono sum" : "Disarmed", { exact: true })
    .waitFor();
  await program.press("Shift+F10");
  await page.getByRole("menu", { name: "Outputs", exact: true }).waitFor();
  await page.keyboard.press("Escape");
  await screen.getByRole("group", { name: "Monitor output meter" }).click({ button: "right" });
  await page.getByRole("menu", { name: "Monitor output", exact: true }).waitFor();
  await page.keyboard.press("Escape");
  await contained(screen);
  await press(page, "Expand bank to 16 faders");
  await view(page, "off");
  await press(page, "Return to console");
  await view(page, "io");
  await page.evaluate(() => {
    Object.defineProperty(document, "hidden", { configurable: true, value: true });
    document.dispatchEvent(new Event("visibilitychange"));
  });
  await view(page, "off");
  await page.evaluate(() => {
    delete document.hidden;
    document.dispatchEvent(new Event("visibilitychange"));
  });
  await view(page, "io");
  assert.deepEqual(await edits(page), []);
}

async function checkPatch(page) {
  await press(page, "ROUTING");
  const screen = page.locator(".console-screen");
  const rows = screen.locator(".patch-channels button");
  await rows.first().waitFor();
  await contained(screen);
  await rows.nth(2).click({ button: "right" });
  await page.getByRole("menuitem", { name: "Stage Off" }).click();
  assert.equal(await rows.nth(2).getAttribute("data-changed"), "true");
  await rows.nth(2).focus();
  await page.keyboard.press("Shift+F10");
  await page.getByRole("menuitem", { name: "Revert this channel" }).click();
  assert.equal(await rows.nth(2).getAttribute("data-changed"), "false");
  await screen.locator(".patch-controls .select__trigger").click();
  await page.getByRole("option", { name: "Inputs 9–16" }).click();
  await press(screen, "Review 8");
  assert.equal(await screen.locator(".patch-review li").count(), 8);
  assert.equal(await screen.locator(".patch-review li small").count(), 8);
  await page.keyboard.press("Escape");
  await press(screen, "Discard");
  await rows.first().click();
  await button(screen, "Input 1").focus();
  await page.keyboard.press("ArrowRight");
  await page.keyboard.press("Enter");
  await press(screen, "25–32");
  await rows.last().click();
  await press(screen, "Input 30");
  await press(page, "Expand bank to 16 faders");
  await press(page, "Return to console");
  await press(screen, "Review 2");
  await screen.getByText(/Input unavailable/).waitFor();
  assert.deepEqual(await edits(page), [], "Staging a bank or a channel must be silent");
  await press(screen, "Apply 2 changes");
  await rows.first().waitFor();
  const changes = await edits(page);
  assert.equal(changes.length, 1, "A patch must use a single engine revision");
  assert.equal(changes[0][0], "apply_input_patch");
  const { sources, expectedSources } = changes[0][1];
  assert.equal(sources.length, 32);
  assert.deepEqual(
    sources.map((s) => s.channel_index),
    Array.from({ length: 32 }, (_, index) => (index === 0 ? 1 : index === 31 ? 29 : index)),
  );
  assert.deepEqual(
    expectedSources.map((s) => s.channel_index),
    Array.from({ length: 32 }, (_, i) => i),
  );
  await press(screen, "1–8");
  await rows.first().click();
  await press(screen, "Input 3");
  await press(screen, "Review 1");
  await page.evaluate(() => {
    window.conflict = true;
  });
  await press(screen, "Apply 1 change");
  await press(screen, "Discard draft");
  assert.match(await rows.first().textContent(), /Off/);
  assert.equal((await edits(page)).length, 1);
  const failure = page.locator(".notice.failure");
  assert.match(await failure.textContent(), /The live input patch changed/);
  assert.doesNotMatch(await failure.textContent(), /expectedSources/);
  await press(failure, "Dismiss operation error");
}

async function checkEffects(page) {
  const screen = page.locator(".console-screen");
  const action = (name) => page.getByRole("menuitem", { name, exact: true }).click();
  const rack = async () => {
    await tab(screen, "Rack");
    await view(page, "fx");
    await screen.locator(".rack-module").first().waitFor();
    await contained(screen);
  };
  const inspector = page.locator(".inspector-heading h2");
  await press(page, "EFFECTS");
  await view(page, "fx");
  await rack();
  assert.equal(await screen.locator(".rack-module").count(), 3);
  const delay = screen.getByRole("article", { name: "Delay" });
  assert.match(await delay.textContent(), /1 send/);
  await page.waitForFunction(() => {
    const bars = document.querySelectorAll('[data-effect="delay"] .level-lane > div');
    return (
      bars.length === 3 &&
      bars[1].style.clipPath &&
      bars[2].style.clipPath &&
      bars[1].style.clipPath !== bars[2].style.clipPath
    );
  });
  await button(screen, "Open Delay").click({ button: "right" });
  assert.equal(await page.getByRole("menu").getAttribute("aria-label"), "Delay · Bus 15");
  assert.equal(await inspector.textContent(), "Reverb return");
  await action("Inspect in rack");
  assert.equal(await inspector.textContent(), "Delay return");
  assert.equal(await delay.getAttribute("data-inspected"), "true");
  await press(screen, "Delay actions");
  await action("Open FX meters");
  await screen.getByRole("button", { name: /^Open Delay · Bus 15/ }).click();
  await view(page, "off");
  await button(screen, "Tap tempo").waitFor();
  await contained(screen);
  await tab(screen, "Chorus");
  await contained(screen);
  assert.equal(await inspector.textContent(), "Chorus return");
  await rack();
  await press(screen, "Set up Reverb");
  await view(page, "off");
  await contained(screen);
  assert.equal(await button(screen, "Bypassed").isDisabled(), true);
  await press(screen, "Prepare bus");
  assert.match(await review(page), /direct Main LR/);
  assert.deepEqual(
    await edits(page),
    [],
    "Inspecting a return or declining setup must never rewire audio",
  );
  await rack();
  await button(screen, "Open Delay").focus();
  await page.keyboard.press("Shift+F10");
  await action("Bypass return");
  assert.equal(await inspector.textContent(), "Delay return");
  await press(screen, "Enable Delay");
  await page.waitForFunction(() => window.edits.length >= 2);
  const settings = {
    bus_index: 14,
    return_gain_db: -18,
    time_ms: 375,
    width: 0.75,
    feedback: 0.28,
  };
  assert.deepEqual(
    await edits(page),
    [false, true].map((enabled) => [
      "set_effect_settings",
      { effect: { kind: "delay", settings: { ...settings, enabled } } },
    ]),
  );
  await press(screen, "Delay actions");
  await action("Inspect channel sends");
  await view(page, "off");
  await screen.getByText("Channel sends", { exact: true }).waitFor();
  assert.equal(
    await screen
      .locator('.send-strip[data-selected="true"] button[aria-pressed]')
      .first()
      .textContent(),
    "Piano and tracks L",
  );
  assert.deepEqual(await edits(page), []);
}

async function checkRoutes(page, programRunning) {
  const screen = page.locator(".console-screen");
  await tab(screen, "Bus taps");
  await view(page, "off");
  await contained(screen);
  await press(screen, "Channel → LR");
  const warning = await review(page);
  assert.match(warning, /CH 1 and linked CH 2/);
  assert.deepEqual(await edits(page), [], "Cancelling a linked route change must be silent");
  const row = screen.getByRole("group", { name: "Bus 1", exact: true });
  await button(row, "Pre EQ").click({ button: "right" });
  await page.getByRole("menuitem", { name: "Inspect send" }).waitFor();
  await page.keyboard.press("Escape");
  await press(row, "Pre EQ");
  await review(page);
  assert.deepEqual(await edits(page), [], "Cancelling a live tap change must be silent");
  await press(row, "Pre EQ");
  await review(page, "Change tap");
  assert.deepEqual(await edits(page), [
    ["set_send_tap_point", { channelIndex: 0, busIndex: 0, tapPoint: "PreEq" }],
  ]);
  await press(screen, "9–16");
  await press(screen, "Bus 15 to Main LR");
  await review(page);
  assert.deepEqual(await edits(page), [], "Routing an active FX send direct must be explicit");
  await tab(screen, "Outputs");
  await view(page, "io");
  await screen.getByText("USB Headset", { exact: true }).waitFor();
  const monitor = screen.locator(".output-meter").last();
  assert.equal(await monitor.getAttribute("data-live"), String(programRunning));
  await monitor.getByText(programRunning ? "Running" : "Waiting", { exact: true }).waitFor();
  await contained(screen);
  await press(screen, "Output setup ›");
  await view(page, "off");
  assert.equal(
    await screen.getByRole("tab", { name: "Output" }).getAttribute("aria-selected"),
    "true",
  );
}

async function exercise(browser, url, width, height) {
  const page = await browser.newPage({ viewport: { width, height } });
  const errors = [];
  page.on("pageerror", (e) => errors.push(e.message));
  page.setDefaultTimeout(6000);
  try {
    const programRunning = width > 1200;
    await page.addInitScript(simulateMixer, 24);
    await page.addInitScript(installOverview, programRunning);
    await page.goto(url);
    await checkMeters(page);
    await checkPatch(page);
    await checkRoutes(page, programRunning);
    await checkEffects(page);
    assert.deepEqual(errors, []);
    console.log("Meter, routing and FX interactions passed", width, height);
  } finally {
    await page.close();
  }
}

async function main() {
  const { preview } = await import("vite");
  const browser = await webkit.launch();
  const local = process.argv.includes("--dev");
  let server;
  try {
    if (!local)
      server = await preview({ preview: { host: "127.0.0.1", port: 0, strictPort: false } });
    const url = local ? "http://127.0.0.1:1420/" : server.resolvedUrls.local[0];
    for (const [width, height] of [
      [1200, 760],
      [1920, 1080],
      [2560, 1440],
    ]) {
      await exercise(browser, url, width, height);
    }
  } finally {
    await server?.close();
    await browser.close();
  }
}

main().catch((error) => {
  console.error(error);
  process.exitCode = 1;
});
