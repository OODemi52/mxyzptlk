import assert from "node:assert/strict";
import { readFile } from "node:fs/promises";
import { test } from "node:test";
import ts from "typescript";

// Exercise the actual dependency-free TypeScript module without introducing a
// second bundler or a test-only runtime into the application.
const source = await readFile(new URL("../src/services/latest-write.ts", import.meta.url), "utf8");
const { outputText } = ts.transpileModule(source, {
  compilerOptions: { target: ts.ScriptTarget.ES2020, module: ts.ModuleKind.ESNext },
});
const moduleUrl = `data:text/javascript;base64,${Buffer.from(outputText).toString("base64")}`;
let moduleNumber = 0;
const freshWrites = () => import(`${moduleUrl}#${moduleNumber++}`);

function deferred() {
  let resolve;
  let reject;
  const promise = new Promise((yes, no) => {
    resolve = yes;
    reject = no;
  });
  return { promise, resolve, reject };
}

const unexpectedFailure = (error) => assert.fail(String(error));

test("continuous gestures keep the in-flight write and only the latest queued value", async () => {
  const { writeLatest, pauseLatestWrites } = await freshWrites();
  const first = deferred();
  const values = [];
  writeLatest(
    "fader",
    async () => {
      values.push(1);
      await first.promise;
    },
    unexpectedFailure,
  );
  writeLatest(
    "fader",
    async () => {
      values.push(2);
    },
    unexpectedFailure,
  );
  writeLatest(
    "fader",
    async () => {
      values.push(3);
    },
    unexpectedFailure,
  );
  const paused = pauseLatestWrites();
  first.resolve();
  const resume = await paused;
  assert.deepEqual(values, [1, 3]);
  resume();
});

test("the recall barrier drains discrete changes and their recovery reads", async () => {
  const { runWrite, pauseLatestWrites, areWritesPaused } = await freshWrites();
  const write = deferred();
  const recovery = deferred();
  const recovering = deferred();
  runWrite(
    "mute",
    () => write.promise,
    async () => {
      recovering.resolve();
      await recovery.promise;
    },
  );
  let entered = false;
  const paused = pauseLatestWrites().then((resume) => {
    entered = true;
    return resume;
  });
  assert.equal(areWritesPaused(), true);
  write.reject(new Error("device is reconnecting"));
  await recovering.promise;
  assert.equal(entered, false);
  recovery.resolve();
  const resume = await paused;
  assert.equal(entered, true);
  resume();
  assert.equal(areWritesPaused(), false);
});

test("discrete changes run in order without dropping intermediate actions", async () => {
  const { runWrite, pauseLatestWrites } = await freshWrites();
  const first = deferred();
  const values = [];
  runWrite(
    "mute",
    async () => {
      values.push("mute");
      await first.promise;
    },
    unexpectedFailure,
  );
  runWrite(
    "mute",
    async () => {
      values.push("unmute");
    },
    unexpectedFailure,
  );
  runWrite(
    "mute",
    async () => {
      values.push("mute");
    },
    unexpectedFailure,
  );
  assert.deepEqual(values, ["mute"]);
  const paused = pauseLatestWrites();
  first.resolve();
  const resume = await paused;
  assert.deepEqual(values, ["mute", "unmute", "mute"]);
  resume();
});

test("paused mixer changes are ignored while monitoring-only work can continue", async () => {
  const { runWrite, writeLatest, pauseLatestWrites } = await freshWrites();
  const resume = await pauseLatestWrites();
  const values = [];
  runWrite(
    "mute",
    async () => {
      values.push("mute");
    },
    unexpectedFailure,
  );
  writeLatest(
    "fader",
    async () => {
      values.push("fader");
    },
    unexpectedFailure,
  );
  writeLatest(
    "rta",
    async () => {
      values.push("rta");
    },
    unexpectedFailure,
    { runWhilePaused: true },
  );
  const releaseSecondPause = await pauseLatestWrites();
  assert.deepEqual(values, ["rta"]);
  resume();
  releaseSecondPause();
});

test("an unrelated discrete control does not wait behind a slow control", async () => {
  const { runWrite, pauseLatestWrites } = await freshWrites();
  const linking = deferred();
  const values = [];
  runWrite("linking", () => linking.promise, unexpectedFailure);
  runWrite(
    "mute",
    async () => {
      values.push("mute");
    },
    unexpectedFailure,
  );
  assert.deepEqual(values, ["mute"]);
  const paused = pauseLatestWrites();
  linking.resolve();
  const resume = await paused;
  resume();
});

test("nested pauses and repeated resume calls do not release another owner's barrier", async () => {
  const { pauseLatestWrites, areWritesPaused } = await freshWrites();
  const first = await pauseLatestWrites();
  const second = await pauseLatestWrites();
  first();
  first();
  assert.equal(areWritesPaused(), true);
  second();
  assert.equal(areWritesPaused(), false);
});

test("a failure drops the stale queued gesture but preserves a new gesture during recovery", async () => {
  const { writeLatest, pauseLatestWrites } = await freshWrites();
  const first = deferred();
  const recovery = deferred();
  const recovering = deferred();
  const values = [];
  writeLatest(
    "fader",
    () => first.promise,
    async () => {
      recovering.resolve();
      await recovery.promise;
    },
  );
  writeLatest(
    "fader",
    async () => {
      values.push("stale");
    },
    unexpectedFailure,
  );
  first.reject(new Error("write failed"));
  await recovering.promise;
  writeLatest(
    "fader",
    async () => {
      values.push("new");
    },
    unexpectedFailure,
  );
  const paused = pauseLatestWrites();
  recovery.resolve();
  const resume = await paused;
  assert.deepEqual(values, ["new"]);
  resume();
});

test("losing a mix snapshot holds edits but not mutes or meter requests", async () => {
  const api = await freshWrites();
  const before = api.mixRevision();
  const notifications = [];
  const unsubscribe = api.subscribeMixSync(() => notifications.push(api.needsMixSync()));
  api.setMixSyncRequired(true);
  assert.ok(api.mixRevision() > before);
  assert.equal(api.areWritesPaused(), true);
  assert.equal(api.isMixChanging(), false, "operator can still confirm stopping a device");
  const values = [];
  const write = (key) => async () => {
    values.push(key);
  };
  api.runWrite("solo", write("solo"), unexpectedFailure);
  api.writeLatest("effect", write("effect"), unexpectedFailure);
  api.runWrite("mute", write("mute"), unexpectedFailure, { muteWhenStale: true });
  api.writeLatest("rta", write("rta"), unexpectedFailure, { runWhilePaused: true });
  const current = await api.beginMixRecovery();
  assert.equal(current(), true);
  assert.deepEqual(values, ["mute", "rta"]);
  api.setMixSyncRequired(false);
  assert.equal(current(), false);
  api.runWrite("solo", write("solo"), unexpectedFailure);
  assert.deepEqual(values, ["mute", "rta", "solo"]);
  assert.deepEqual(notifications, [true, false]);
  unsubscribe();
});

test("a slow background refresh cannot rewind a newer mute or transport command", async () => {
  const api = await freshWrites();
  api.setMixSyncRequired(true);
  const first = await api.beginMixRecovery();
  const mute = deferred();
  api.runWrite("mute", () => mute.promise, unexpectedFailure, { muteWhenStale: true });
  assert.equal(first(), false);
  let reading = false;
  const retry = api.beginMixRecovery().then((current) => {
    reading = true;
    return current;
  });
  await Promise.resolve();
  assert.equal(reading, false, "drain the mute before refreshing");
  mute.resolve();
  const second = await retry;
  assert.equal(first(), false, "the old response stays invalid after the mute settles");
  assert.equal(second(), true);
  const resume = await api.pauseLatestWrites();
  resume();
  assert.equal(second(), false);
  assert.equal(api.needsMixSync(), true);
});
