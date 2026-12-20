import assert from "node:assert/strict";
import test from "node:test";
import { loadModule } from "./helpers/load-module.mjs";

const { getFaderScale } = await loadModule(
  new URL("../src/features/fader-bank/utils/slider.ts", import.meta.url),
);

test("the fader ruler uses the same linear dB travel as the thumb", () => {
  const marks = getFaderScale(-60, 12);
  assert.equal(marks[0].percent, 0);
  assert.equal(marks.at(-1).percent, 100);
  assert.equal(marks.find((mark) => mark.db === 0).percent, (100 * 60) / 72);
  assert.deepEqual(
    marks.filter((mark) => mark.db >= -10 && mark.db <= 0).map((mark) => mark.db),
    [-10, -7.5, -5, -2.5, 0],
  );
});

test("send scales respect the maximum gain of each bus", () => {
  for (const max of [-12, 0, 6.0206]) {
    const marks = getFaderScale(-60, max);
    assert.ok(marks.every(({ db, percent }) => db <= max && percent >= 0 && percent <= 100));
    assert.ok(marks[0].major);
    assert.equal(marks[0].db, -60);
  }
  assert.deepEqual(getFaderScale(0, 0), []);
});
