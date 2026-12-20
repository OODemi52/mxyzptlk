const assert = require("node:assert/strict");

// An explicit, in-desk decision. In particular, pressing Enter twice while
// editing a value must not accept a second, riskier action.
async function review(page, choice = "Cancel") {
  const prompt = page.getByRole("alertdialog");
  await prompt.waitFor();
  assert.equal(await prompt.evaluate((e) => e.ownerDocument.activeElement?.textContent), "Cancel");
  const text = await prompt.innerText();
  if (choice === "Escape") await page.keyboard.press("Escape");
  else await prompt.getByRole("button", { name: choice, exact: true }).click();
  await prompt.waitFor({ state: "hidden" });
  return text;
}

module.exports = { review };
