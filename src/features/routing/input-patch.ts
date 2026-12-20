import type { ChannelSource } from "./types";

export function sourceIndex(source: ChannelSource): number | null {
  return source.kind === "input_channel" ? source.channel_index : null;
}

export function samePatch(a: ChannelSource[], b: ChannelSource[]) {
  return a.length === b.length && a.every((source, i) => sourceIndex(source) === sourceIndex(b[i]));
}

/** Assign a contiguous bank or a single strip without mutating the live mix. */
export function patchInputs(
  sources: ChannelSource[],
  first: number,
  input: number | null,
  count = 1,
) {
  if (
    !Number.isInteger(first) ||
    first < 0 ||
    !Number.isInteger(count) ||
    count <= 0 ||
    first + count > sources.length ||
    (input !== null && (!Number.isInteger(input) || input < 0 || input + count > sources.length))
  ) {
    return sources;
  }
  return sources.map((source, i): ChannelSource => {
    if (i < first || i >= first + count) return source;
    return input === null
      ? { kind: "off" }
      : { kind: "input_channel", channel_index: input + i - first };
  });
}

export function inspectPatch(
  live: ChannelSource[],
  proposed: ChannelSource[],
  availableInputs: number,
) {
  const users = new Map<number, number[]>();
  const changes: number[] = [];
  let unavailable = 0;
  proposed.forEach((source, index) => {
    const input = sourceIndex(source);
    if (!live[index] || input !== sourceIndex(live[index])) changes.push(index);
    if (input === null) return;
    if (input >= availableInputs) unavailable++;
    const channels = users.get(input);
    if (channels) channels.push(index);
    else users.set(input, [index]);
  });
  const shared = Array.from(users.values()).filter((channels) => channels.length > 1).length;
  return { users, shared, unavailable, changes };
}
