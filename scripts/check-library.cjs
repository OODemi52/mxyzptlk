// Optional WebKit regression checks with no access to files or audio devices.
const assert = require("node:assert/strict");
const { webkit } = require("playwright");
const { simulateMixer } = require("./bench-meters.cjs");

function installLibrary() {
  document.addEventListener(
    "readystatechange",
    () => {
      const bridge = window.__TAURI_INTERNALS__;
      const invoke = bridge.invoke;
      const stamp = 1768041000000;
      const profiles = ["Sunday", "Rehearsal"].map((name, i) => ({
        name,
        updated_at_epoch_ms: stamp + i,
      }));
      const sessions = ["Choir", "Band", "Partial"].map((name, i) => ({
        name,
        path: "/audio/" + name,
        created_at_epoch_ms: stamp - i * 1000,
        sample_rate: 48000,
        frames: 48000 * 312,
        channels: 32,
        state: i === 0 ? "complete" : "interrupted",
        recovered: false,
        error: null,
      }));
      const recorder = {
        name: null,
        recording: false,
        finishing: false,
        session_path: null,
        sample_rate: 48000,
        channels: 32,
        frames: 0,
        default_folder: "/audio",
        error: null,
      };
      const playback = {
        active: false,
        playing: false,
        program_enabled: false,
        session_path: null,
        name: null,
        position_seconds: 0,
        duration_seconds: 312,
        loop_start_seconds: null,
        loop_end_seconds: null,
        underflow_frames: 0,
        error: null,
      };
      window.calls = [];
      window.library = { profiles, recorder, playback };
      bridge.invoke = async (command, args) => {
        if (command === "list_profiles") return structuredClone(profiles);
        if (command === "list_recording_sessions") return structuredClone(sessions);
        if (command === "get_recording_status") return structuredClone(recorder);
        if (command === "get_playback_status") return structuredClone(playback);
        if (command === "get_export_status")
          return { exporting: false, cancelling: false, error: null };
        if (
          command.endsWith("_profile") ||
          command.includes("recording_") ||
          command === "open_profile_exports" ||
          command === "set_playback_program" ||
          command === "return_to_live_input"
        ) {
          window.calls.push([command, args]);
        }
        if (command === "duplicate_profile" || command === "rename_profile") {
          if (window.failName) throw new Error("Profile save failed");
          const source = profiles.find((p) => p.name === args.source.name);
          const updated = { name: args.name, updated_at_epoch_ms: source.updated_at_epoch_ms + 10 };
          if (command === "duplicate_profile") profiles.push(updated);
          else Object.assign(source, updated);
        }
        if (command === "save_profile") {
          const current = profiles.find((p) => p.name === args.name);
          if (current) current.updated_at_epoch_ms++;
          else profiles.push({ name: args.name, updated_at_epoch_ms: stamp + 20 });
        }
        if (command === "delete_profile")
          profiles.splice(
            profiles.findIndex((p) => p.name === args.name),
            1,
          );
        if (command === "import_profile")
          throw new Error('A profile named "Sunday" already exists.');
        if (command === "export_profile") return "/exports/mix-profile.json";
        if (command === "recover_recording_session") {
          const session = sessions.find((s) => s.path === args.path);
          session.recovered = true;
          return structuredClone(session);
        }
        if (command === "open_recording_playback") {
          Object.assign(playback, {
            active: true,
            session_path: args.path,
            name: sessions.find((s) => s.path === args.path).name,
          });
          return structuredClone(playback);
        }
        return invoke(command, args);
      };
    },
    { once: true },
  );
}

const button = (scope, name) => scope.getByRole("button", { name, exact: true });
const click = (scope, name) => button(scope, name).click();

async function exercise(page, url) {
  const errors = [];
  page.on("pageerror", (e) => errors.push(e.message));
  page.setDefaultTimeout(5500);
  await page.addInitScript(simulateMixer, 32);
  await page.addInitScript(installLibrary);
  await page.goto(url);
  const edits = () => page.evaluate(() => window.calls.splice(0));
  const choose = (name) => page.getByRole("menuitem", { name }).click();
  const profiles = page.locator(".profile-library");
  const profile = (name) => button(profiles, name);
  const dialog = page.getByRole("dialog");
  const field = dialog.getByLabel("New profile name");
  const clickRow = async (target, item) => {
    await target.click({ button: "right" });
    await choose(item);
  };
  const session = (name) =>
    page.locator(".session-row").filter({ has: page.getByText(name, { exact: true }) });

  await click(page, "Open Profiles");
  await profile("Sunday").click();
  await clickRow(profile("Rehearsal"), /Duplicate/);
  assert.equal(await field.inputValue(), "Rehearsal copy");
  await field.fill("Sunday");
  assert.equal(await button(dialog, "Duplicate").isDisabled(), true);
  await field.fill("Choir mix");
  assert.deepEqual(await edits(), []);
  await field.press("Enter");
  await profile("Choir mix").waitFor();
  assert.deepEqual(await edits(), [
    [
      "duplicate_profile",
      {
        source: { name: "Rehearsal", updated_at_epoch_ms: 1768041000001 },
        name: "Choir mix",
      },
    ],
  ]);
  assert.equal(await profile("Choir mix").getAttribute("aria-pressed"), "true");

  await profile("Rehearsal").press("Shift+F10");
  await choose(/Rename/);
  await field.fill("Soundcheck");
  await page.evaluate(() => {
    window.failName = true;
  });
  await click(dialog, "Rename");
  await dialog.getByRole("alert").waitFor();
  assert.equal(await field.inputValue(), "Soundcheck");
  assert.equal(await profile("Rehearsal").count(), 1);
  await page.evaluate(() => {
    window.failName = false;
  });
  await click(dialog, "Rename");
  await profile("Soundcheck").waitFor();
  const names = await edits();
  assert.deepEqual(
    names.map(([cmd]) => cmd),
    ["rename_profile", "rename_profile"],
  );
  assert.equal(names[1][1].source.name, "Rehearsal");

  await click(profiles, "Sunday actions");
  await choose(/Export saved JSON/);
  await profiles.getByText(/Exported saved profile/).waitFor();
  assert.deepEqual(await edits(), [
    ["export_profile", { name: "Sunday", expectedUpdatedAtEpochMs: 1768041000000 }],
  ]);
  assert.equal(await profile("Soundcheck").getAttribute("aria-pressed"), "true");
  await clickRow(profile("Sunday"), /Delete profile/);
  await click(dialog, "Cancel");
  assert.deepEqual(await edits(), []);
  await clickRow(profile("Choir mix"), /Delete profile/);
  await click(dialog, "Delete");
  await profile("Choir mix").waitFor({ state: "detached" });
  assert.deepEqual(await edits(), [
    ["delete_profile", { name: "Choir mix", expectedUpdatedAtEpochMs: 1768041000011 }],
  ]);

  await clickRow(profile("Sunday"), /Load profile/);
  assert.equal(
    await dialog.evaluate((element) => element.ownerDocument.activeElement.textContent),
    "Cancel",
  );
  await page.keyboard.press("Escape");
  assert.deepEqual(await edits(), []);
  await clickRow(profile("Sunday"), /Load profile/);
  await click(dialog, "Load");
  await profiles.getByText(/Loaded “Sunday”/).waitFor();
  assert.deepEqual(await edits(), [
    ["load_profile", { name: "Sunday", expectedUpdatedAtEpochMs: 1768041000000 }],
  ]);
  await profiles.getByLabel("Profile name").fill("Sunday");
  await click(profiles, "Save");
  assert.deepEqual(await edits(), []);
  await click(dialog, "Replace");
  await profiles.getByText(/Saved “Sunday”/).waitFor();
  assert.deepEqual(await edits(), [
    [
      "save_profile",
      {
        name: "Sunday",
        expectedUpdatedAtEpochMs: 1768041000000,
        createOnly: false,
      },
    ],
  ]);

  await profiles.locator('input[type="file"]').setInputFiles({
    name: "profile.json",
    mimeType: "application/json",
    buffer: Buffer.from("{}"),
  });
  await button(profiles, "Cancel import").waitFor();
  assert.equal(await button(profiles, "Sunday actions").isDisabled(), true);
  await click(profiles, "Cancel import");
  await edits();
  await click(page, "Recordings");
  await clickRow(session("Band"), /Session details/);
  await dialog.getByText("/audio/Band", { exact: true }).waitFor();
  await click(dialog, "Done");
  assert.deepEqual(await edits(), []);
  await clickRow(session("Band").getByText("Band", { exact: true }), /Open folder/);
  assert.deepEqual(await edits(), [["open_recording_session", { path: "/audio/Band" }]]);
  await click(session("Band"), "Band actions");
  await choose(/Recover session/);
  await click(dialog, "Cancel");
  assert.deepEqual(await edits(), []);
  await clickRow(session("Band"), /Recover session/);
  await click(dialog, "Recover");
  await session("Band")
    .getByText(/Recovered/)
    .waitFor();
  assert.deepEqual(await edits(), [["recover_recording_session", { path: "/audio/Band" }]]);

  await clickRow(session("Choir"), /Open remix/);
  await page.evaluate(() =>
    Object.assign(window.library.recorder, { recording: true, session_path: "/audio/Other" }),
  );
  await page.waitForFunction(() => document.querySelector(".session-row .button").disabled);
  await click(dialog, "Open remix");
  await dialog.getByRole("alert").waitFor();
  await click(dialog, "Cancel");
  assert.deepEqual(await edits(), [], "A newly started recording must block the stale action");
  await page.evaluate(() =>
    Object.assign(window.library.recorder, { recording: false, session_path: null }),
  );
  await page.waitForFunction(() => !document.querySelector(".session-row .button").disabled);
  await clickRow(session("Choir"), /Open remix/);
  await click(dialog, "Open remix");
  await page.waitForFunction(() => window.library.playback.active);
  assert.deepEqual(await edits(), [["open_recording_playback", { path: "/audio/Choir" }]]);
  await click(page, "Open Profiles");
  await click(page, "Recordings");
  await session("Partial").click({ button: "right" });
  assert.equal(await page.getByRole("menuitem", { name: /Recover session/ }).isDisabled(), true);
  await page.keyboard.press("Escape");
  await clickRow(session("Choir"), /Show playback controls/);
  const transport = page.locator("#remix-playback");
  await transport.waitFor();
  await page.evaluate(() =>
    Object.assign(window.library.playback, {
      name: "Sunday morning worship with the full band and the choir",
      position_seconds: 4705,
      duration_seconds: 16200,
      loop_start_seconds: 4400,
      loop_end_seconds: 4706,
    }),
  );
  await transport.getByText(/Sunday morning worship/).waitFor();
  for (const [width, height] of [
    [1200, 760],
    [1341, 760],
    [1440, 860],
    [1920, 1080],
  ]) {
    await page.setViewportSize({ width, height });
    const clipped = await transport.evaluate((e) =>
      [e, e.parentElement].some((el) => el.scrollWidth > el.clientWidth + 1),
    );
    assert.equal(clipped, false, "Playback controls clipped at " + width);
  }
  const { review } = require("./review-prompt.cjs");
  await click(transport, "Enable program output");
  assert.match(await review(page), /recorded playback to Program/);
  await click(transport, "Return to Live");
  assert.match(await review(page), /Return to the live mix/);
  assert.deepEqual(
    await edits(),
    [],
    "Showing playback cannot reopen the session or enable program",
  );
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
    console.log("Library menu checks passed, including stale status, cancellation and recovery.");
  } finally {
    await server?.close();
    await browser.close();
  }
}

main().catch((error) => {
  console.error(error);
  process.exitCode = 1;
});
