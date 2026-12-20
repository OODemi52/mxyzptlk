import { invokeTauri } from "./_client";
import type { SoloMode } from "@/features/engine/types";

export async function setChannelGainDb(
  channelIndex: number,
  gainDb: number,
): Promise<void> {
  await invokeTauri("set_channel_gain_db", { channelIndex, gainDb });
}

export async function setChannelInputGainDb(
  channelIndex: number,
  gainDb: number,
): Promise<void> {
  await invokeTauri("set_channel_input_gain_db", { channelIndex, gainDb });
}

export async function setChannelSolo(
  channelIndex: number,
  solo: boolean,
): Promise<void> {
  await invokeTauri("set_channel_solo", { channelIndex, solo });
}

export async function clearSolos(): Promise<void> {
  await invokeTauri("clear_solos", null);
}

export async function setChannelMute(
  channelIndex: number,
  muted: boolean,
): Promise<void> {
  await invokeTauri("set_channel_mute", { channelIndex, muted });
}

export async function setChannelPan(
  channelIndex: number,
  pan: number,
): Promise<void> {
  await invokeTauri("set_channel_pan", { channelIndex, pan });
}

export async function setChannelPolarityInverted(
  channelIndex: number,
  inverted: boolean,
): Promise<void> {
  await invokeTauri("set_channel_polarity_inverted", {
    channelIndex,
    inverted,
  });
}

export async function setMasterGainDb(gainDb: number): Promise<void> {
  await invokeTauri("set_master_gain_db", { gainDb });
}

export async function setMasterMute(muted: boolean): Promise<void> {
  await invokeTauri("set_master_mute", { muted });
}

export async function setMasterLimiterThresholdDb(
  thresholdDb: number,
): Promise<void> {
  await invokeTauri("set_master_limiter_threshold_db", { thresholdDb });
}

export async function setSoloMode(mode: SoloMode): Promise<void> {
  await invokeTauri("set_solo_mode", { mode });
}

export async function setMonitorGainDb(gainDb: number): Promise<void> {
  await invokeTauri("set_monitor_gain_db", { gainDb });
}

export async function setMonitorMute(muted: boolean): Promise<void> {
  await invokeTauri("set_monitor_mute", { muted });
}

export async function setBusGainDb(
  busIndex: number,
  gainDb: number,
): Promise<void> {
  await invokeTauri("set_bus_gain_db", { busIndex, gainDb });
}

export async function setBusMute(
  busIndex: number,
  muted: boolean,
): Promise<void> {
  await invokeTauri("set_bus_mute", { busIndex, muted });
}

export async function setBusSolo(
  busIndex: number,
  solo: boolean,
): Promise<void> {
  await invokeTauri("set_bus_solo", { busIndex, solo });
}

export async function setBusPan(busIndex: number, pan: number): Promise<void> {
  await invokeTauri("set_bus_pan", { busIndex, pan });
}

export async function setBusPolarityInverted(
  busIndex: number,
  inverted: boolean,
): Promise<void> {
  await invokeTauri("set_bus_polarity_inverted", { busIndex, inverted });
}
