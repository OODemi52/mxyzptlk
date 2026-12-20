import assert from "node:assert/strict";
import { createHash } from "node:crypto";
import { readFile } from "node:fs/promises";
import test from "node:test";
import { QueryClient, onlineManager } from "@tanstack/react-query";
import { loadModule } from "./helpers/load-module.mjs";

test("local IPC reads and operator commands execute while disconnected", {timeout: 2000}, async () => {
  const { queryDefaults } = await loadModule(new URL("../src/services/query-defaults.ts", import.meta.url));
  const client = new QueryClient({ defaultOptions: queryDefaults });
  const previous = onlineManager.isOnline();
  onlineManager.setOnline(false);
  try {
    assert.equal(await client.fetchQuery({queryKey: ["status"], queryFn: () => "running"}), "running");
    const stop = client.getMutationCache().build(client, {mutationFn: () => "stopped"});
    assert.equal(await stop.execute(), "stopped");
  } finally {
    onlineManager.setOnline(previous);
    client.clear();
  }
});

test("React Scan is an opt-in development tool, outside the packaged assets", async () => {
  const html = await readFile(new URL("../index.html", import.meta.url), "utf8");
  const scripts = [...html.matchAll(/<script\b[^>]*\bsrc="([^"]+)"/g)].map(match => match[1]);
  assert.deepEqual(scripts, ["/src/main.tsx"]);
  const path = "/scripts/vendor/react-scan-0.5.7/auto.global.js";
  const asset = await readFile(new URL(".." + path, import.meta.url));
  assert.equal(createHash("sha256").update(asset).digest("base64"), "ZCl80jsqk+Fnf+xlxfRiTADmIHa4sMpJZLf1wvMV8YA=");
  const { loadConfigFromFile } = await import("vite");
  const saved = process.env.MXYZPTLK_SCAN;
  try {
    for (const enabled of ["0", "1"]) {
      process.env.MXYZPTLK_SCAN = enabled;
      const { config } = await loadConfigFromFile({ command: "serve", mode: "development" });
      const plugin = config.plugins.find(({ name }) => name === "opt-in-react-scan");
      assert.equal(plugin.apply, "serve");
      const tags = plugin.transformIndexHtml();
      if (enabled === "1") {
        assert.equal(tags[0].attrs.src, path);
        assert.equal(tags[0].injectTo, "head-prepend");
      } else {
        assert.equal(tags, undefined);
      }
    }
  } finally {
    if (saved === undefined) delete process.env.MXYZPTLK_SCAN;
    else process.env.MXYZPTLK_SCAN = saved;
  }
});
