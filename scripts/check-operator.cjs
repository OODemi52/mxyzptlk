const assert = require("node:assert/strict");
const { review } = require("./review-prompt.cjs");
const {
  exercise,
  button,
  menuItem,
  tab,
  right,
  writes,
  select,
} = require("./operator-fixture.cjs");

async function contained(page, selector) {
  const problems = await page.locator(selector).evaluateAll((nodes) =>
    nodes.flatMap((node) => {
      const { x, y, right, bottom } = node.getBoundingClientRect();
      const pointer = node.matches(".control-tip[data-side=top]") ? 10 : 0;
      return node.scrollWidth - node.clientWidth > 2 ||
        node.scrollHeight - node.clientHeight > 2 + pointer ||
        x < 0 ||
        y < 0 ||
        right > innerWidth + 1 ||
        bottom > innerHeight + 1
        ? [
            {
              className: node.className,
              x,
              y,
              right,
              bottom,
              dy: node.scrollHeight - node.clientHeight,
              dx: node.scrollWidth - node.clientWidth,
            },
          ]
        : [];
    }),
  );
  assert.deepEqual(problems, []);
}

async function levelChanges(page) {
  const geometry = () =>
    page.locator(".level-bar>span:last-child, .processor-scale>span").evaluateAll((nodes) =>
      nodes.map((n) => {
        const r = n.getBoundingClientRect();
        return [r.x, r.y, r.width, r.height, Math.max(0, n.scrollWidth - n.clientWidth)];
      }),
    );
  const inject = async (peak, reduction) => {
    await page.evaluate(
      ([peak, reduction]) => Object.assign(window.desk, { peak, reduction }),
      [peak, reduction],
    );
    await page.waitForTimeout(280);
  };
  await inject(-7.5, -3.5);
  const home = await geometry();
  await inject(-105.1, -44.2);
  assert.deepEqual(await geometry(), home, "changing dBFS digits must not move the levels");
  assert.match(await page.locator(".signal-overview").innerText(), /-105\.1 dBFS/);
  await page.locator(".signal-path button").first().click();
  await page.waitForFunction(() =>
    document.querySelector(".config-levels")?.textContent.includes("-12.0"),
  );
  assert.equal(await page.evaluate(() => window.desk.view), "io");
  await tab(page, "HOME");
  await page.waitForFunction(() => window.desk.view === "off");
  await page.locator(".signal-path button").nth(1).click();
  const gate = await geometry();
  await inject(-3, -1);
  assert.deepEqual(await geometry(), gate, "gain reduction must stay aligned");
  await contained(page, ".processor-scale,.inspector-heading");
}

async function help(page) {
  assert.equal(await button(page, "Control tips").count(), 0);
  assert.equal(await page.locator(".mixer-fader-tooltip").count(), 0);
  const topic = page.locator(".control-tip");
  const attack = page.locator('.inspector [aria-label="Attack control"]');
  await page.locator('.inspector [data-control="gateAttack"] [data-tip-label]').hover();
  await topic.filter({ hasText: "Gate attack" }).waitFor();
  await contained(page, ".control-tip");
  await page.mouse.down();
  assert.equal(await topic.count(), 0);
  await page.mouse.up();
  await attack.hover();
  await attack.focus();
  await page.keyboard.press("Shift+?");
  assert.match(await topic.innerText(), /Gate attack/);
  await page.keyboard.press("Escape");
  assert.equal(await topic.count(), 0);
  await right(attack);
  await menuItem(page, "About Gate attack").click();
  assert.match(await page.getByRole("dialog").innerText(), /consonants/);
  await button(page, "Close guide").click();
}

async function bank(page) {
  const press = (name) => button(page, name).click();
  const row = page.locator(".strip-row .fader-strip");
  await press("Channels 9-16");
  await press("Expand bank to 16 faders");
  assert.equal(await row.count(), 16);
  assert.equal(await row.first().getAttribute("data-strip-index"), "0");
  await contained(page, ".mixer-status,.strip-row,.fader-strip,.bank-footer");
  await page.keyboard.press("Shift+F");
  assert.equal(await row.count(), 8);
  assert.equal(await row.first().getAttribute("data-strip-index"), "8");
  assert.equal(await page.getByRole("tab", { name: "GATE" }).getAttribute("aria-selected"), "true");
  await page.keyboard.press("Shift+F");
  await press("Channels 17-32");
  await select(page, 15);
  await press("Return to console");
  assert.equal(await row.first().getAttribute("data-strip-index"), "24");
  assert.match(await page.locator(".inspector-heading").innerText(), /CH 32/);
  await press("Channels 1-8");
  await select(page);
  await tab(page, "HOME");
}

async function menus(page) {
  const key = page.keyboard;
  const menu = page.getByRole("menu");
  const press = (name) => button(page, name).click();
  const origin = button(page, "Channel 8 actions");
  const ctrl = button(page, "Channel 7 actions");
  await ctrl.click({ modifiers: ["Control"] });
  assert.match(await menu.getAttribute("aria-label"), /CH 7/);
  await key.press("Escape");
  await origin.focus();
  await key.press("Shift+F10");
  assert.match(await menu.getAttribute("aria-label"), /CH 8/);
  await key.press("End");
  assert.match(await page.evaluate(() => document.activeElement.innerText), /Preview link 7\/8/);
  await key.press("Home");
  await key.press("ArrowDown");
  assert.match(await page.evaluate(() => document.activeElement.innerText), /Choose icon/);
  await key.press("Escape");
  assert.ok(await origin.evaluate((el) => document.activeElement === el));
  await right(origin);
  await key.type("dyn");
  await key.press("Enter");
  assert.match(await page.locator(".inspector-heading").innerText(), /CH 8/);
  await select(page);
  await right(origin);
  // Simulate a bank rebind while the menu is open. The original action must disappear.
  await button(page, "Channels 9-16").evaluate((el) => el.click());
  await menu.waitFor({ state: "hidden" });
  await press("Channels 1-8");
  await right(origin);
  await page.mouse.click(4, 4);
  await menu.waitFor({ state: "hidden" });
  await press("Buses 9-16");
  await right(button(page, "Bus 15 actions"));
  await menuItem(page, "Equalizer").click();
  assert.match(await page.locator(".inspector-heading").innerText(), /BUS 15/);
  await press("Channels 1-8");
  await select(page);
  await right(button(page, "Channel 1 actions"));
  await menuItem(page, /Preview link 1\/2/).click();
  const dialog = page.getByRole("dialog");
  assert.match(await dialog.innerText(), /Lead.*Keys L/);
  await key.press("Escape");
  assert.deepEqual(
    await writes(page),
    [],
    "navigation, menu dismissal, preview and tips have no audio writes",
  );
  await right(button(page, "Channel 1 actions"));
  await menuItem(page, /Preview link 1\/2/).click();
  await button(dialog, "Link pair").click();
  await dialog.waitFor({ state: "hidden" });
  assert.deepEqual(await writes(page), [["set_channel_linked", { channelIndex: 0, linked: true }]]);
  await tab(page, "HOME");
}

async function entry(page) {
  const key = page.keyboard;
  const first = page.locator(".strip-row .fader-strip").first();
  const level = first.locator(".fader-control .numeric-readout");
  const field = first.locator("input.numeric-readout");
  const dialog = page.getByRole("dialog");
  await level.dblclick();
  await field.fill("13 dB");
  await field.press("Enter");
  assert.equal(await field.getAttribute("aria-invalid"), "true");
  // Check that the browser owns editing commands without opening a native
  // macOS context menu that can consume the next automated mouse gesture.
  assert.ok(
    await field.evaluate((el) =>
      el.dispatchEvent(
        new MouseEvent("contextmenu", { bubbles: true, cancelable: true, button: 2 }),
      ),
    ),
  );
  assert.equal(await page.getByRole("menu").count(), 0, "preserve text editing menus");
  await field.press("Escape");
  await level.dblclick();
  await field.fill("-39");
  await field.blur();
  assert.deepEqual(await writes(page), []);
  await level.dblclick();
  await field.fill("-5.5 dB");
  await field.press("Enter");
  assert.deepEqual(await writes(page), [
    ["set_channel_gain_db", { channelIndex: 0, gainDb: -5.5 }],
  ]);
  await right(first.locator(".mixer-fader-track"));
  assert.match(await page.getByRole("menu").innerText(), /Linked pair 1\/2/);
  await menuItem(page, "Copy value").click();
  const pan = page.locator('.inspector .numeric-readout[data-control="pan"]');
  await right(pan);
  assert.ok(await menuItem(page, /Paste value/).isDisabled());
  await key.press("Escape");
  await right(page.locator(".strip-row .mixer-fader-track").nth(4));
  await menuItem(page, /Paste/).click();
  assert.deepEqual(await writes(page), [
    ["set_channel_gain_db", { channelIndex: 4, gainDb: -5.5 }],
  ]);
  await pan.dblclick();
  const value = page.locator(".inspector input.numeric-readout");
  await value.fill("36R");
  await value.press("Enter");
  assert.deepEqual(await writes(page), [["set_channel_pan", { channelIndex: 0, pan: 0.36 }]]);
  await right(level);
  await menuItem(page, /Enter value/).click();
  await dialog.locator("input").fill("10 dB");
  await button(dialog, "Apply").click();
  const warning = await review(page);
  assert.match(warning, /raise the live level/);
  assert.match(warning, /Linked pair 1\/2/);
  assert.equal(await dialog.locator("input").inputValue(), "10 dB");
  await key.press("Escape");
  assert.deepEqual(await writes(page), []);
  await tab(page, "SENDS");
  const send = page.locator(".send-strip").first();
  await send.locator(".numeric-readout").dblclick();
  await send.locator("input.numeric-readout").fill("-13.2 dB");
  await key.press("Enter");
  const [[cmd, payload]] = await writes(page);
  assert.equal(cmd, "set_send_level");
  assert.equal(payload.channelIndex, 0);
  assert.equal(payload.busIndex, 0);
  assert.ok(Math.abs(payload.level - 10 ** (-13.2 / 20)) < 0.0001);
  await right(send.locator(".numeric-readout"));
  await page.getByRole("menuitemcheckbox", { name: "Pre EQ" }).click();
  assert.match(await review(page, "Escape"), /Change this active send/);
  assert.deepEqual(await writes(page), [], "canceling keeps a live send tap unchanged");
}

async function precision(page) {
  await tab(page, "HOME");
  const level = page.locator('.inspector .encoder[data-control="fader"]');
  await right(level.locator("[role=slider]"));
  assert.match(await page.getByRole("menu").innerText(), /CH 1 · Lead · Linked pair 1\/2/);
  await page.keyboard.press("Escape");
  const enter = async (control, text) => {
    await control.locator("button.numeric-readout").click();
    const input = control.locator("input.numeric-readout");
    await input.fill(text);
    await input.press("Enter");
  };
  await enter(level, "-5.2 dB");
  assert.deepEqual(await writes(page), [
    ["set_channel_gain_db", { channelIndex: 0, gainDb: -5.2 }],
  ]);
  assert.equal(await level.locator("button.numeric-readout").innerText(), "-5.2 dB");
  const limit = page.locator('.encoder[data-control="ceiling"]').first();
  await enter(limit, "-0.1");
  assert.deepEqual(await writes(page), [
    ["set_master_limiter_threshold_db", { thresholdDb: -0.1 }],
  ]);
  assert.equal(await limit.locator("button.numeric-readout").innerText(), "-0.1 dB");
  await enter(limit, "0");
  assert.match(await review(page), /no headroom/);
  assert.deepEqual(await writes(page), []);
  await enter(limit, "0");
  await review(page, "Apply change");
  assert.deepEqual(await writes(page), [["set_master_limiter_threshold_db", { thresholdDb: 0 }]]);
  assert.equal(await limit.locator("button.numeric-readout").innerText(), "0.0 dB");
  await enter(limit, "-1");
  await writes(page);
}

async function monitor(page) {
  const picker = page.locator(".monitor-picker");
  const menu = page.getByRole("menu");
  await picker.click();
  await contained(page, ".action-menu");
  assert.ok(await page.getByRole("menuitemcheckbox", { name: /Program test/ }).isDisabled());
  await menuItem(page, "Use system default now").click();
  assert.match(await review(page), /solo/);
  assert.deepEqual(
    await writes(page),
    [],
    "declining keeps the private solo in the existing headphones",
  );
  await picker.click();
  await page.evaluate(() => (window.desk.defaultId = "usb"));
  await menu.waitFor({ state: "hidden", timeout: 5000 });
  assert.deepEqual(await writes(page), [], "system output changes never move the monitor");
  await picker.click();
  await page.getByRole("menuitemcheckbox", { name: /Wired phones/ }).click();
  await review(page, "Switch monitor");
  await page.waitForFunction(() => window.desk.monitor === "phones");
  assert.deepEqual(await writes(page), [["set_monitor_output_device", { deviceId: "phones" }]]);
  await page.waitForFunction(() =>
    document.querySelector(".monitor-picker")?.innerText.includes("Wired phones"),
  );
  await picker.click();
  await menuItem(page, "Use system default now").click();
  await review(page, "Switch monitor");
  await page.waitForFunction(() => window.desk.monitor === "usb");
  assert.deepEqual(await writes(page), [["set_monitor_output_device", { deviceId: "usb" }]]);
}

async function checkOperator(page) {
  await select(page);
  await levelChanges(page);
  await help(page);
  await bank(page);
  await menus(page);
  await entry(page);
  await precision(page);
  await monitor(page);
}
exercise(checkOperator, [
  [1200, 760],
  [1440, 900],
  [1920, 1080],
  [2560, 1440],
]).catch((error) => {
  console.error(error);
  process.exitCode = 1;
});
