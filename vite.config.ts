import { defineConfig } from "vite";
import react from "@vitejs/plugin-react";
import tsconfigPaths from "vite-tsconfig-paths";

// @ts-expect-error process is a nodejs global
const { TAURI_DEV_HOST: host, MXYZPTLK_SCAN, VITE_MIXER_BUILD } = process.env;

// https://vite.dev/config/
export default defineConfig({
  // The project-local cache sits outside the plugin's built-in node_modules exclusion.
  plugins: [
    react({ exclude: /\/(?:\.vite|scripts\/vendor)\// }),
    tsconfigPaths(),
    {
      name: "mixer-startup-version",
      transformIndexHtml(html) {
        const build = String(VITE_MIXER_BUILD || "Local build").replace(/[^a-z0-9 ._·()-]/gi, "");
        return html.replace("__MIXER_REVISION__", build);
      },
    },
    {
      name: "opt-in-react-scan",
      apply: "serve",
      transformIndexHtml() {
        if (MXYZPTLK_SCAN !== "1") return;
        return [
          {
            tag: "script",
            attrs: { src: "/scripts/vendor/react-scan-0.5.7/auto.global.js" },
            injectTo: "head-prepend",
          },
        ];
      },
    },
  ],
  // The iMac uses the system WebKit. A class static block in any dependency
  // can otherwise stop parsing before React mounts. Keep CSS and JS targets
  // independent and load one local module without a preload graph.
  build: {
    target: ["es2020", "safari14"],
    cssTarget: "safari15.4",
    modulePreload: false,
    chunkSizeWarningLimit: 1500,
    rollupOptions: { output: { inlineDynamicImports: true } },
  },
  // Keep optimized chunks local to this checkout even when node_modules is shared.
  cacheDir: ".vite",

  // Vite options tailored for Tauri development and only applied in `tauri dev` or `tauri build`
  //
  // 1. prevent Vite from obscuring rust errors
  clearScreen: false,
  // 2. tauri expects a fixed port, fail if that port is not available
  server: {
    port: 1420,
    strictPort: true,
    host: host || false,
    // WebKit can retain imports of old chunks across Tauri dev launches.
    headers: { "Cache-Control": "no-cache" },
    hmr: host
      ? {
          protocol: "ws",
          host,
          port: 1421,
        }
      : undefined,
    watch: {
      // 3. tell Vite to ignore watching `src-tauri`
      ignored: ["**/src-tauri/**"],
    },
  },
});
