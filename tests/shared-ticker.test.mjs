import assert from "node:assert/strict";
import test from "node:test";
import { loadModule } from "./helpers/load-module.mjs";

const { subscribeTicker } = await loadModule(new URL("../src/features/meter/utils/shared-ticker.ts", import.meta.url));

function setup(context) {
  const timers = new Map();
  const listeners = new Set();
  const cleanups = [];
  const previousWindow = Object.getOwnPropertyDescriptor(globalThis, "window");
  const previousDocument = Object.getOwnPropertyDescriptor(globalThis, "document");
  let nextId = 0;
  const document = {
    visibilityState: "visible",
    addEventListener: (_type, listener) => listeners.add(listener),
    removeEventListener: (_type, listener) => listeners.delete(listener),
  };
  Object.defineProperty(globalThis, "document", { configurable: true, value: document });
  Object.defineProperty(globalThis, "window", {
    configurable: true,
    value: {
      setTimeout: (callback) => {
        const id = ++nextId;
        timers.set(id, callback);
        return id;
      },
      clearTimeout: (id) => timers.delete(id),
    },
  });
  context.after(() => {
    for (const cleanup of cleanups) cleanup();
    assert.equal(timers.size, 0, "no timer survives the final unsubscribe");
    assert.equal(listeners.size, 0, "no visibility listener survives cleanup");
    if (previousWindow) Object.defineProperty(globalThis, "window", previousWindow);
    else Reflect.deleteProperty(globalThis, "window");
    if (previousDocument) Object.defineProperty(globalThis, "document", previousDocument);
    else Reflect.deleteProperty(globalThis, "document");
  });
  return {
    timers,
    listeners,
    subscribe: (callback, interval = 150) => {
      const cleanup = subscribeTicker(interval, callback);
      cleanups.push(cleanup);
      return cleanup;
    },
    tick: () => {
      const next = timers.entries().next().value;
      assert.ok(next, "expected a pending meter tick");
      const [id, callback] = next;
      timers.delete(id);
      callback();
    },
    setHidden: (hidden) => {
      document.visibilityState = hidden ? "hidden" : "visible";
      for (const listener of listeners) listener();
    },
  };
}

test("meter subscribers share one timer without restarting it on mount", (context) => {
  const clock = setup(context);
  let ticks = 0;
  clock.subscribe(() => ticks += 1);
  const firstTimer = [...clock.timers.keys()][0];
  for (let index = 0; index < 31; index += 1) clock.subscribe(() => ticks += 1);
  assert.deepEqual([...clock.timers.keys()], [firstTimer]);
  assert.equal(clock.listeners.size, 1);
  clock.tick();
  assert.equal(ticks, 32);
  assert.equal(clock.timers.size, 1);
});

test("hidden meters stop ticking and refresh once when shown", (context) => {
  const clock = setup(context);
  let ticks = 0;
  clock.subscribe(() => ticks += 1);
  clock.setHidden(true);
  assert.equal(clock.timers.size, 0);
  clock.subscribe(() => ticks += 1);
  assert.equal(clock.timers.size, 0);
  clock.setHidden(false);
  assert.equal(ticks, 2);
  assert.equal(clock.timers.size, 1);
});

test("unsubscribing twice cannot remove a newer ticker", (context) => {
  const clock = setup(context);
  const previous = clock.subscribe(() => {});
  previous();
  clock.subscribe(() => {});
  previous();
  clock.subscribe(() => {});
  assert.equal(clock.timers.size, 1);
  assert.equal(clock.listeners.size, 1);
});

test("reused callbacks are separate subscriptions", (context) => {
  const clock = setup(context);
  let ticks = 0;
  const callback = () => ticks += 1;
  const first = clock.subscribe(callback);
  clock.subscribe(callback);
  first();
  clock.tick();
  assert.equal(ticks, 1);
});

test("repeated screen mounts release all timers and listeners", (context) => {
  const clock = setup(context);
  for (let index = 0; index < 1000; index += 1) {
    const unsubscribe = clock.subscribe(() => {});
    unsubscribe();
  }
  assert.equal(clock.timers.size, 0);
  assert.equal(clock.listeners.size, 0);
});

test("invalid intervals cannot create a busy timer loop", () => {
  for (const interval of [0, -1, NaN, Infinity]) {
    assert.throws(() => subscribeTicker(interval, () => {}), RangeError);
  }
});
