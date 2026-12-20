// Only installed in the headless browser. There is no native device bridge.
const assert = require("node:assert/strict");
const { webkit } = require("playwright");
const { simulateMixer } = require("./bench-meters.cjs");

function install() {
  document.addEventListener(
    "readystatechange",
    () => {
      const bridge = window.__TAURI_INTERNALS__;
      const invoke = bridge.invoke;
      let engine, routing, links;
      const simulated = (window.desk = {
        peak: -8,
        reduction: -3,
        view: "off",
        writes: [],
        monitor: "usb",
        program: "program",
        input: "1",
        fail: null,
        defaultId: "phones",
        inputs: [{ id: "1", name: "USB card", is_default: true }],
        devices: [
          { id: "program", name: "Program test" },
          { id: "usb", name: "USB Headset" },
          { id: "phones", name: "Wired phones" },
        ],
      });
      bridge.invoke = async (cmd, args) => {
        if (cmd === "set_meter_view") simulated.view = args.view;
        else if (
          cmd !== "set_rta_target" &&
          /^(set_|apply_|clear_|start_|load_|delete_|save_|prepare_)/.test(cmd)
        ) {
          simulated.writes.push([cmd, structuredClone(args)]);
          if (cmd === simulated.fail) {
            simulated.fail = null;
            throw new Error("Live settings changed. Review again.");
          }
        }
        if (cmd === "get_engine_state") {
          if (!engine) {
            engine = await invoke(cmd, args);
            engine.channels[0].gain_db = -2;
            engine.channels[0].compressor_enabled = true;
            engine.channels[0].compressor_ratio = 2.5;
            engine.channels[0].eq_bands[2].enabled = true;
            engine.channels[0].eq_bands[2].gain_db = -1.5;
            engine.buses[14].muted = true;
            engine.buses[14].gain_db = -11;
            engine.buses[14].pan = 0.42;
            engine.buses[14].solo = true;
            Object.assign(engine.delay, { time_ms: 410, feedback: 0.34, return_gain_db: -12.5 });
          }
          return structuredClone(engine);
        }
        if (cmd === "get_routing_snapshot") {
          if (!routing) {
            routing = await invoke(cmd, args);
            routing.channel_sources[0].channel_index = 3;
            routing.channel_routes[0].name = "Lead";
            routing.channel_routes[1].name = "Keys L";
            routing.channel_routes[2].name = "Keys R";
            Object.assign(routing.channel_routes[0].sends[0], { enabled: true, level: 0.45 });
          }
          return structuredClone(routing);
        }
        if (cmd === "get_linking_snapshot") {
          if (!links) {
            links = await invoke(cmd, args);
            links.buses[14] = links.buses[15] = true;
          }
          return structuredClone(links);
        }
        if (cmd === "get_signal_snapshot") {
          const s = await invoke(cmd, args);
          const peak = 10 ** (simulated.peak / 20);
          s.levels.channels[0] = s.levels.post_fader_channels[0] = { peak, rms: peak * 0.7 };
          s.expander.channels[0] = s.compressor.channels[0] = simulated.reduction;
          if (simulated.view === "io")
            s.details = {
              kind: "io",
              inputs: s.levels.channels.map((_, i) => (i === 3 ? 0.25 : 0.05)),
              program: [0.3, 0.4],
              monitor: [0.1, 0.2],
            };
          return s;
        }
        if (cmd === "list_input_devices") return structuredClone(simulated.inputs);
        if (cmd === "list_output_devices")
          return simulated.devices.map((d) => ({ ...d, is_default: d.id === simulated.defaultId }));
        if (cmd === "get_audio_io_state") {
          return {
            ...(await invoke(cmd, args)),
            selected_input_device_id: simulated.input,
            selected_output_device_id: simulated.program,
            selected_monitor_device_id: simulated.monitor,
            input_status: simulated.input ? "running" : "stopped",
            output_status: simulated.program ? "running" : "stopped",
            monitor_sample_rate: 48000,
            monitor_primed: true,
            monitor_status: "running",
          };
        }
        if (cmd === "set_monitor_output_device") simulated.monitor = args.deviceId;
        if (cmd === "set_output_device") simulated.program = args.deviceId;
        if (cmd === "set_input_device") simulated.input = args.deviceId;
        if (cmd === "clear_output_device") simulated.program = null;
        if (cmd === "clear_input_device") simulated.input = null;
        if (cmd === "clear_monitor_output_device") simulated.monitor = null;
        if (cmd === "list_profiles" || cmd === "list_recording_sessions") return [];
        if (cmd === "set_channel_pan") engine.channels[args.channelIndex].pan = args.pan;
        if (cmd === "set_channel_gain_db") engine.channels[args.channelIndex].gain_db = args.gainDb;
        if (cmd === "set_send_enabled")
          routing.channel_routes[args.channelIndex].sends[args.busIndex].enabled = args.enabled;
        if (cmd === "set_send_level")
          routing.channel_routes[args.channelIndex].sends[args.busIndex].level = args.level;
        if (cmd === "set_send_tap_point")
          routing.channel_routes[args.channelIndex].sends[args.busIndex].tap_point = args.tapPoint;
        if (cmd === "set_channel_linked") {
          const a = args.channelIndex,
            b = a ^ 1;
          links.channels[a] = links.channels[b] = args.linked;
          if (args.linked) {
            for (const k of ["gain_db", "muted", "solo"])
              engine.channels[b][k] = engine.channels[a][k];
            routing.channel_routes[b].to_master = routing.channel_routes[a].to_master;
          }
        }
        if (cmd === "apply_processing") {
          const { target, change } = args;
          const strip = (target.kind === "channel" ? engine.channels : engine.buses)[target.index];
          for (const [stage, values] of Object.entries(change)) {
            if (stage === "eq") strip.eq_bands = structuredClone(values);
            else
              for (const [key, val] of Object.entries(values)) {
                strip[(stage === "gate" ? "expander_" : "compressor_") + key] = val;
              }
          }
        }
        if (cmd === "apply_input_patch") routing.channel_sources = structuredClone(args.sources);
        if (cmd === "apply_effect_tone")
          Object.assign(engine[args.change.effect], args.change.settings);
        return invoke(cmd, args);
      };
    },
    { once: true },
  );
}

const button = (root, name) => root.getByRole("button", { name, exact: true }).first();
const menuItem = (root, name) => root.getByRole("menuitem", { name }).first();
const tab = (root, name) => root.getByRole("tab", { name, exact: true }).click();
const right = (loc) => loc.click({ button: "right" });
const writes = (page) => page.evaluate(() => window.desk.writes.splice(0));
const select = (page, index = 0) =>
  page
    .locator(".strip-row .fader-strip")
    .nth(index)
    .getByText(/^select$/i)
    .click();

async function exercise(test, viewports) {
  const { preview } = await import("vite");
  const browser = await webkit.launch();
  let server;
  try {
    if (!process.argv.includes("--dev"))
      server = await preview({ preview: { host: "127.0.0.1", port: 0, strictPort: false } });
    const url = server?.resolvedUrls.local[0] ?? "http://127.0.0.1:1420/";
    for (const [width, height] of viewports) {
      const page = await browser.newPage({ viewport: { width, height } });
      const errors = [];
      page.setDefaultTimeout(6500);
      page.on("pageerror", (e) => errors.push(e.message));
      await page.addInitScript(simulateMixer, 32);
      await page.addInitScript(install);
      await page.goto(url);
      await page.locator(".mixer-workspace").waitFor();
      try {
        await test(page, width);
        assert.deepEqual(errors, []);
        console.log(test.name, "passed", width, height);
      } catch (error) {
        if (process.env.MIXER_FAILURE_SCREENSHOT)
          await page.screenshot({ path: process.env.MIXER_FAILURE_SCREENSHOT });
        if (errors.length) console.error(errors);
        throw error;
      } finally {
        await page.close();
      }
    }
  } finally {
    await server?.close();
    await browser.close();
  }
}
module.exports = { exercise, button, menuItem, tab, right, writes, select };
