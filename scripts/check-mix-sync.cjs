// Failure injection on the simulated WebKit mixer. No native devices or files.
const assert = require("node:assert/strict");
const { exercise, button, menuItem, tab, right, writes } = require("./operator-fixture.cjs");
const { review } = require("./review-prompt.cjs");

function injectReads() {
  const bridge = window.__TAURI_INTERNALS__;
  const invoke = bridge.invoke;
  const fault = (window.fault = {
    remaining: 0,
    recalls: 0,
    master: false,
    muted: false,
    reads: 0,
    playback: {
      active: false,
      playing: false,
      program_enabled: false,
      name: "Practice",
      session_path: "/session",
      position_seconds: 5,
      duration_seconds: 100,
      loop_start_seconds: null,
      loop_end_seconds: null,
      underflow_frames: 0,
      error: null,
    },
  });
  bridge.invoke = async (cmd, args) => {
    if (cmd === "list_profiles")
      return ["Rehearsal", "Sunday"].map((name, i) => ({
        name,
        updated_at_epoch_ms: 1234000 + i,
      }));
    if (cmd === "load_profile") {
      fault.recalls++;
      // One missed reply, then a prolonged failure on an unrelated snapshot.
      fault.remaining = args.name === "Rehearsal" ? 1 : 100;
    }
    if (cmd === "get_mute_groups_snapshot" && fault.remaining > 0) {
      fault.remaining--;
      throw new Error("Injected failed mix read");
    }
    if (cmd === "get_engine_state") {
      const data = await invoke(cmd, args);
      fault.reads++;
      if (fault.recalls)
        data.reverb = {
          ...data.reverb,
          enabled: fault.recalls === 1,
          bus_index: fault.recalls === 1 ? 15 : 11,
          return_gain_db: -8,
        };
      data.master_muted = fault.master;
      data.channels[0].muted = fault.muted;
      if (fault.hold) {
        fault.hold = false;
        await new Promise((resolve) => {
          window.releaseRead = resolve;
        });
      }
      return data;
    }
    if (cmd === "set_master_mute" || cmd === "set_channel_mute") {
      await invoke(cmd, args);
      if (cmd === "set_master_mute") fault.master = args.muted;
      else fault.muted = args.muted;
      return;
    }
    if (cmd === "get_playback_status") return structuredClone(fault.playback);
    if (cmd === "list_recording_sessions") return [];
    if (cmd === "get_recording_status") return { recording: false, finishing: false };
    if (["set_recording_playback", "set_playback_program", "return_to_live_input"].includes(cmd)) {
      window.desk.writes.push([cmd, args]);
      if (cmd === "set_recording_playback") {
        fault.playback.playing = args.playing;
        fault.remaining = 0;
        fault.hold = true;
      }
      if (cmd === "set_playback_program") fault.playback.program_enabled = args.enabled;
      if (cmd === "return_to_live_input") fault.playback.active = false;
      return structuredClone(fault.playback);
    }
    return invoke(cmd, args);
  };
}

async function checkMixSync(page, width) {
  await page.evaluate(injectReads);
  const press = (name) => button(page, name).click();
  const dialog = page.getByRole("dialog");
  const profiles = page.locator(".profile-library");
  const screen = page.locator(".console-screen");
  const retry = button(page, "Retry mix refresh");
  async function recall(name) {
    await right(button(profiles, name));
    await menuItem(page, /Load profile/).click();
    await button(dialog, "Load").click();
    await profiles.getByText("Loaded “" + name + "”.").waitFor();
  }
  await press("Open Profiles");
  await recall("Rehearsal");
  assert.equal(await retry.count(), 0);
  assert.equal(await page.evaluate(() => window.fault.remaining), 0);
  await recall("Sunday");
  await retry.waitFor();
  assert.equal(await page.evaluate(() => window.fault.recalls), 2, "never repeat a command");
  assert.deepEqual(
    (await writes(page)).map((x) => x[0]),
    ["load_profile", "load_profile"],
  );
  assert.equal(
    await retry.evaluate((e) => {
      const row = e.closest(".notice");
      return (
        row.scrollWidth <= row.clientWidth + 1 && row.getBoundingClientRect().right <= innerWidth
      );
    }),
    true,
    "recovery controls must remain visible",
  );

  await press("EFFECTS");
  await tab(page, "Reverb");
  await button(screen, "Small room").click();
  const strip = page.locator(".strip-row .fader-strip").first();
  const mute = button(strip, "Mute");
  await mute.click();
  await mute.click();
  assert.deepEqual(
    await writes(page),
    [
      ["set_channel_mute", { channelIndex: 0, muted: true }],
      ["set_channel_mute", { channelIndex: 0, muted: true }],
    ],
    "the stale slot stays blocked and a stale switch can only mute",
  );

  // A retry may finish after an urgent mute. Don't restore its older read.
  await page.evaluate(() => Object.assign(window.fault, { remaining: 0, hold: true }));
  await retry.click();
  await page.waitForFunction(() => !!window.releaseRead);
  await press("Mute Main");
  assert.deepEqual(await writes(page), [["set_master_mute", { muted: true }]]);
  await page.evaluate(() => {
    window.fault.remaining = 100;
    window.releaseRead();
    delete window.releaseRead;
  });
  await page.waitForFunction(
    () => !document.querySelector('[aria-label="Retry mix refresh"]')?.disabled,
  );
  assert.equal(await retry.count(), 1);

  await press("Open Outputs");
  for (const [section, label, command] of [
    ["Output", "Disarm Program", "clear_output_device"],
    ["Input", "Disarm input", "clear_input_device"],
  ]) {
    await tab(page, section);
    await button(screen, "Disarm").click();
    await review(page, "Escape");
    assert.deepEqual(await writes(page), []);
    await button(screen, "Disarm").click();
    await review(page, label);
    assert.deepEqual(
      (await writes(page)).map((x) => x[0]),
      [command],
    );
  }

  await page.evaluate(() =>
    Object.assign(window.fault.playback, {
      active: true,
      playing: true,
      program_enabled: true,
    }),
  );
  await page.getByRole("button", { name: /Open playback controls/ }).click();
  const transport = page.locator("#remix-playback");
  await button(transport, "Pause").click();
  await page.waitForFunction(() => !!window.releaseRead);
  await press("Mute Main");
  assert.deepEqual(await writes(page), [
    ["set_recording_playback", { playing: false }],
    ["set_master_mute", { muted: true }],
  ]);
  await page.evaluate(() => {
    window.fault.remaining = 100;
    window.releaseRead();
    delete window.releaseRead;
  });
  await button(transport, "Program on · switch to monitor only").click();
  await button(transport, "Return to Live").click();
  await review(page);
  assert.deepEqual(
    (await writes(page)).map((x) => x[0]),
    ["set_playback_program"],
  );
  await button(transport, "Return to Live").click();
  await review(page, "Return to Live");
  await transport.waitFor({ state: "hidden" });
  assert.deepEqual(
    (await writes(page)).map((x) => x[0]),
    ["return_to_live_input"],
  );
  await page.evaluate(() => {
    window.fault.remaining = 0;
  });
  if (width === 1200) await retry.click();
  // The other viewport exercises automatic recovery with no button press.
  await retry.waitFor({ state: "hidden" });
  await press("EFFECTS");
  await tab(page, "Reverb");
  await button(screen, "Small room").click();
  const [[command, { effect }], ...extra] = await writes(page);
  assert.equal(command, "set_effect_settings");
  assert.equal(effect.settings.bus_index, 11);
  assert.equal(effect.settings.enabled, false);
  assert.equal(effect.settings.return_gain_db, -8);
  assert.deepEqual(extra, []);

  // Reject a normal FX write. Recovery must start after that write has left
  // its queue, even if a later mute fails during the recovery read.
  await page.evaluate(() => {
    window.desk.fail = "set_effect_settings";
    window.fault.hold = true;
  });
  await button(screen, "Wide hall").click();
  await page.waitForFunction(() => !!window.releaseRead);
  await page.evaluate(() => {
    window.desk.fail = "set_master_mute";
  });
  await press("Mute Main");
  await page
    .locator(".notice.failure")
    .filter({ hasText: /Master mute/ })
    .waitFor();
  await press("Mute Main");
  assert.deepEqual(
    (await writes(page)).map((x) => x[0]),
    ["set_effect_settings", "set_master_mute", "set_master_mute"],
  );
  await page.evaluate(() => {
    window.releaseRead();
    delete window.releaseRead;
  });
  await retry.click();
  await retry.waitFor({ state: "hidden" });
  await press("Dismiss operation error");

  // A failed unmute must revert the optimistic switch, leaving the next
  // gesture free to request the same unmute once the desk has re-synced.
  await page.evaluate(() => {
    window.desk.fail = "set_channel_mute";
  });
  await mute.click();
  await page
    .locator(".notice.failure")
    .filter({ hasText: /Channel mute/ })
    .waitFor();
  await retry.waitFor({ state: "hidden" });
  await mute.click();
  assert.deepEqual(await writes(page), [
    ["set_channel_mute", { channelIndex: 0, muted: false }],
    ["set_channel_mute", { channelIndex: 0, muted: false }],
  ]);
}

exercise(checkMixSync, [
  [1200, 760],
  [1920, 1080],
]).catch((error) => {
  console.error(error);
  process.exitCode = 1;
});
