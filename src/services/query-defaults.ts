import type { DefaultOptions } from "@tanstack/react-query";

// These operations talk to Rust on this Mac, never to an internet service.
// In particular Stop Recording must execute now, not on the next Wi-Fi reconnect.
export const queryDefaults = {
  queries: { networkMode: "always" },
  mutations: { networkMode: "always" },
} satisfies DefaultOptions;
