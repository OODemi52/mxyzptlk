// Only the simulated bridge receives changes. Check WebKit keyboard and pointer
// behavior at the minimum window size and a larger desktop size.
const assert = require("node:assert/strict");
const { exercise, button, menuItem, tab, writes, select } = require("./operator-fixture.cjs");
const { review } = require("./review-prompt.cjs");

const focused = (element) => element.evaluate((node) => node === document.activeElement);

async function contained(element) {
  assert.ok(
    await element.evaluate((node) => {
      const box = node.getBoundingClientRect();
      return (
        box.left >= 0 &&
        box.top >= 0 &&
        box.right <= innerWidth &&
        box.bottom <= innerHeight &&
        node.scrollWidth <= node.clientWidth + 1
      );
    }),
    await element.innerText(),
  );
}

async function help(page) {
  const key = page.keyboard;
  const inspector = page.locator(".inspector");
  const screen = page.locator(".console-screen");
  const tip = page.locator(".control-tip[role=tooltip]");
  const menu = page.getByRole("menu");
  const dialog = page.getByRole("dialog");
  const editor = inspector.locator("input.numeric-readout");
  const readout = (id) => inspector.locator('button.numeric-readout[data-control="' + id + '"]');
  const refocused = (id) => readout(id).and(inspector.locator(":focus")).waitFor();
  const dial = (name) => inspector.locator('.encoder[data-control="' + name + '"] [role=slider]');
  const checkTip = async (control, expected) => {
    const before = await control.getAttribute("aria-describedby");
    await control.press("F1");
    assert.equal(await tip.locator("h3").innerText(), expected);
    const description = await control.getAttribute("aria-describedby");
    assert.ok(description?.split(/\s+/).includes(await tip.getAttribute("id")), expected);
    await contained(tip);
    await key.press("Escape");
    assert.equal(await tip.count(), 0);
    assert.equal(await control.getAttribute("aria-describedby"), before);
    assert.ok(await focused(control), expected);
  };
  const inspect = async (controls) => {
    for (const [id, title] of Object.entries(controls)) {
      const control = dial(id);
      await checkTip(control, title);
      await key.press("Shift+F10");
      await contained(menu);
      assert.ok(await focused(menuItem(page, /Enter value/)), title);
      assert.equal(await menuItem(page, /^About /).count(), 1);
      await key.press("Tab");
      assert.equal(await menu.count(), 0);
      assert.ok(await focused(control), title);
    }
  };

  await inspect({ fader: "Fader level", ceiling: "Limiter ceiling" });
  const name = "WWWWWW Other long name 1";
  await button(page, "Channel 1 actions").press("Shift+F10");
  await menuItem(page, /Rename or change color/).click();
  await dialog.getByLabel("Strip name").fill(name);
  await button(dialog, "Save").click();
  await dialog.waitFor({ state: "hidden" });
  assert.deepEqual(await writes(page), [
    ["set_strip_label", { target: { kind: "channel", index: 0 }, changes: { name } }],
  ]);
  await select(page);
  await inspect({ trim: "Digital input trim", pan: "Pan" });
  for (const choice of ["Escape", "Apply change"]) {
    await readout("fader").press("Enter");
    await editor.fill("10");
    await editor.press("Enter");
    await review(page, choice);
    await refocused("fader");
    assert.deepEqual(
      await writes(page),
      choice === "Escape" ? [] : [["set_channel_gain_db", { channelIndex: 0, gainDb: 10 }]],
    );
  }
  await tab(screen, "CONFIG");
  // Bypassed filter dials are out of the tab order. The adjacent toggle
  // must explain the filter before the operator has to switch it on.
  for (const title of ["Low cut", "High cut"]) {
    const toggle = button(inspector, title + " toggle");
    await checkTip(toggle, title);
    assert.deepEqual(await writes(page), []);
    await toggle.click();
    assert.ok((await writes(page)).some(([cmd]) => cmd === "set_channel_eq_band_enabled"));
  }
  await inspect({ lowCut: "Low cut", highCut: "High cut" });
  await tab(screen, "GATE");
  await inspect({
    gateThreshold: "Gate threshold",
    gateRatio: "Expansion ratio",
    gateAttack: "Gate attack",
    gateHold: "Gate hold",
    gateRelease: "Gate release",
    gateRange: "Gate range",
    gateDetector: "Gate sidechain filter",
  });
  const attack = dial("gateAttack");
  const hold = dial("gateHold");
  await attack.click();
  await hold.hover();
  await key.press("Shift+?");
  assert.equal(await tip.locator("h3").innerText(), "Gate hold");
  await key.press("Escape");
  await attack.press("Shift+F10");
  assert.ok((await menu.innerText()).includes(name));
  await key.press("End");
  await key.press("Enter");
  assert.match(await dialog.innerText(), /consonants/);
  await key.press("Escape");
  await dialog.waitFor({ state: "hidden" });
  assert.ok(await focused(attack));

  // WebKit can briefly target body after tabbing past the last enabled
  // control in a native dialog. A shortcut must still leave the desk alone.
  await attack.press("Shift+F10");
  await key.press("Enter");
  const field = dialog.locator("input");
  await field.press("Shift+F");
  await key.press("Shift+?");
  assert.equal(await field.inputValue(), "F?");
  assert.equal(await field.getAttribute("aria-invalid"), "true");
  await key.press("Tab");
  await key.press("Tab");
  await key.press("Shift+F");
  assert.equal(await page.locator(".strip-row .fader-strip").count(), 8);
  assert.equal(await dialog.count(), 1);
  assert.equal(await tip.count(), 0);
  await key.press("Escape");
  await dialog.waitFor({ state: "hidden" });
  assert.ok(await focused(attack));

  await attack.hover();
  await page.waitForTimeout(700);
  assert.equal(await tip.count(), 0, "Hovering or focusing a dial leaves the desk clear");
  await inspector.locator('.encoder[data-control="gateAttack"] [data-tip-label]').hover();
  await tip.filter({ hasText: "Gate attack" }).waitFor();
  const value = readout("gateAttack");
  await value.press("Enter");
  await editor.fill("9");
  await hold.hover();
  await editor.hover();
  await page.waitForTimeout(800);
  assert.equal(await tip.count(), 0, "Hovering over a text edit should not reopen a guide");
  await key.press("Escape");
  await refocused("gateAttack");
  await value.press("Enter");
  await key.press("Tab");
  assert.ok(await focused(hold), "Tab should continue to the next control");
  assert.deepEqual(await writes(page), []);
  await value.press("Enter");
  await editor.fill("9");
  await key.press("Enter");
  await refocused("gateAttack");
  assert.deepEqual(await writes(page), [
    ["set_channel_expander_attack_ms", { channelIndex: 0, attackMs: 9 }],
  ]);
  await attack.press("F1");
  await key.press("ArrowUp");
  assert.equal(await tip.count(), 0);
  assert.deepEqual(await writes(page), [
    ["set_channel_expander_attack_ms", { channelIndex: 0, attackMs: 9.1 }],
  ]);

  await tab(screen, "DYNAMICS");
  await inspect({
    compThreshold: "Compressor threshold",
    compRatio: "Compression ratio",
    compAttack: "Compressor attack",
    compRelease: "Compressor release",
    makeup: "Makeup gain",
    knee: "Compressor knee",
    compDetector: "Compressor sidechain filter",
  });
  await tab(screen, "EQ");
  for (let i = 0; i < 6; i++) {
    await screen.locator(".eq-point").nth(i).click();
    await inspect({ frequency: "EQ frequency" });
  }
  await screen.locator(".eq-point").nth(2).click();
  await inspect({ eqGain: "EQ gain", q: "EQ bandwidth · Q" });
  await checkTip(button(inspector, "Peak"), "Filter shape");
  await tab(screen, "SENDS");
  await inspect({ send: "Send level" });
  await checkTip(
    inspector.getByRole("button", { name: /Send destination bus$/ }),
    "Send source and destination",
  );
  await checkTip(inspector.getByRole("button", { name: /Send tap point$/ }), "Send tap");
  await checkTip(button(inspector, "Send mute"), "Send mute");
  await checkTip(button(inspector, "Sends on faders"), "Sends on faders");
  await button(inspector, "Monitor").click();
  await inspect({ monitor: "Monitor level" });
  await button(inspector, "Back").click();
  await button(page, "Buses 1-8").click();
  await select(page);
  await tab(screen, "SENDS");
  await checkTip(
    inspector.getByRole("button", { name: /Send source channel$/ }),
    "Send source and destination",
  );
  await button(page, "EFFECTS").click();
  await tab(screen, "Reverb");
  await inspect({
    decay: "Reverb decay",
    damping: "Reverb damping",
    reverbReturn: "Reverb return",
  });
  await tab(screen, "Delay");
  await inspect({
    time: "Delay time",
    feedback: "Delay feedback",
    delayWidth: "Delay width",
    delayReturn: "Delay return",
  });
  await tab(screen, "Chorus");
  await inspect({
    rate: "Chorus rate",
    depth: "Chorus depth",
    chorusWidth: "Chorus width",
    chorusReturn: "Chorus return",
  });
  assert.deepEqual(
    await writes(page),
    [],
    "Getting help or dismissing a menu must not change the mix",
  );
}

exercise(help, [
  [1200, 760],
  [1920, 1080],
]).catch((error) => {
  console.error(error);
  process.exitCode = 1;
});
