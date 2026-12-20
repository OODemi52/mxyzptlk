import { invokeTauri } from "./_client";

export async function setChannelEqBandEnabled(
  channelIndex: number,
  bandIndex: number,
  enabled: boolean,
): Promise<void> {
  await invokeTauri("set_channel_eq_band_enabled", {
    channelIndex,
    bandIndex,
    enabled,
  });
}

export async function setChannelEqBandType(
  channelIndex: number,
  bandIndex: number,
  bandType:
    | "LowShelf"
    | "Peak"
    | "HighShelf"
    | "Notch"
    | "BandPass"
    | "LowPass"
    | "HighPass",
): Promise<void> {
  await invokeTauri("set_channel_eq_band_type", {
    channelIndex,
    bandIndex,
    bandType,
  });
}

export async function setChannelEqBandFrequencyHz(
  channelIndex: number,
  bandIndex: number,
  frequencyHz: number,
): Promise<void> {
  await invokeTauri("set_channel_eq_band_frequency_hz", {
    channelIndex,
    bandIndex,
    frequencyHz,
  });
}

export async function setChannelEqBandGainDb(
  channelIndex: number,
  bandIndex: number,
  gainDb: number,
): Promise<void> {
  await invokeTauri("set_channel_eq_band_gain_db", {
    channelIndex,
    bandIndex,
    gainDb,
  });
}

export async function setChannelEqBandQ(
  channelIndex: number,
  bandIndex: number,
  q: number,
): Promise<void> {
  await invokeTauri("set_channel_eq_band_q", { channelIndex, bandIndex, q });
}

export async function setBusEqBandEnabled(
  busIndex: number,
  bandIndex: number,
  enabled: boolean,
): Promise<void> {
  await invokeTauri("set_bus_eq_band_enabled", {
    busIndex,
    bandIndex,
    enabled,
  });
}

export async function setBusEqBandType(
  busIndex: number,
  bandIndex: number,
  bandType:
    | "LowShelf"
    | "Peak"
    | "HighShelf"
    | "Notch"
    | "BandPass"
    | "LowPass"
    | "HighPass",
): Promise<void> {
  await invokeTauri("set_bus_eq_band_type", { busIndex, bandIndex, bandType });
}

export async function setBusEqBandFrequencyHz(
  busIndex: number,
  bandIndex: number,
  frequencyHz: number,
): Promise<void> {
  await invokeTauri("set_bus_eq_band_frequency_hz", {
    busIndex,
    bandIndex,
    frequencyHz,
  });
}

export async function setBusEqBandGainDb(
  busIndex: number,
  bandIndex: number,
  gainDb: number,
): Promise<void> {
  await invokeTauri("set_bus_eq_band_gain_db", {
    busIndex,
    bandIndex,
    gainDb,
  });
}

export async function setBusEqBandQ(
  busIndex: number,
  bandIndex: number,
  q: number,
): Promise<void> {
  await invokeTauri("set_bus_eq_band_q", { busIndex, bandIndex, q });
}
