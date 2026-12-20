import { invokeTauri } from "./_client";

export async function setChannelCompressorEnabled(
  channelIndex: number,
  enabled: boolean,
): Promise<void> {
  await invokeTauri("set_channel_compressor_enabled", {
    channelIndex,
    enabled,
  });
}

export async function setChannelCompressorThresholdDb(
  channelIndex: number,
  thresholdDb: number,
): Promise<void> {
  await invokeTauri("set_channel_compressor_threshold_db", {
    channelIndex,
    thresholdDb,
  });
}

export async function setChannelCompressorRatio(
  channelIndex: number,
  ratio: number,
): Promise<void> {
  await invokeTauri("set_channel_compressor_ratio", { channelIndex, ratio });
}

export async function setChannelCompressorAttackMs(
  channelIndex: number,
  attackMs: number,
): Promise<void> {
  await invokeTauri("set_channel_compressor_attack_ms", {
    channelIndex,
    attackMs,
  });
}

export async function setChannelCompressorReleaseMs(
  channelIndex: number,
  releaseMs: number,
): Promise<void> {
  await invokeTauri("set_channel_compressor_release_ms", {
    channelIndex,
    releaseMs,
  });
}

export async function setChannelCompressorMakeupDb(
  channelIndex: number,
  makeupDb: number,
): Promise<void> {
  await invokeTauri("set_channel_compressor_makeup_db", {
    channelIndex,
    makeupDb,
  });
}

export async function setChannelCompressorDetectorMode(
  channelIndex: number,
  detectorMode: "Peak" | "Rms",
): Promise<void> {
  await invokeTauri("set_channel_compressor_detector_mode", {
    channelIndex,
    detectorMode,
  });
}

export async function setChannelCompressorKneeDb(
  channelIndex: number,
  kneeDb: number,
): Promise<void> {
  await invokeTauri("set_channel_compressor_knee_db", { channelIndex, kneeDb });
}

export async function setChannelCompressorSidechainHpfHz(
  channelIndex: number,
  frequencyHz: number,
): Promise<void> {
  await invokeTauri("set_channel_compressor_sidechain_hpf_hz", {
    channelIndex,
    frequencyHz,
  });
}

export async function setChannelExpanderEnabled(
  channelIndex: number,
  enabled: boolean,
): Promise<void> {
  await invokeTauri("set_channel_expander_enabled", { channelIndex, enabled });
}

export async function setChannelExpanderThresholdDb(
  channelIndex: number,
  thresholdDb: number,
): Promise<void> {
  await invokeTauri("set_channel_expander_threshold_db", {
    channelIndex,
    thresholdDb,
  });
}

export async function setChannelExpanderRatio(
  channelIndex: number,
  ratio: number,
): Promise<void> {
  await invokeTauri("set_channel_expander_ratio", { channelIndex, ratio });
}

export async function setChannelExpanderAttackMs(
  channelIndex: number,
  attackMs: number,
): Promise<void> {
  await invokeTauri("set_channel_expander_attack_ms", {
    channelIndex,
    attackMs,
  });
}

export async function setChannelExpanderHoldMs(
  channelIndex: number,
  holdMs: number,
): Promise<void> {
  await invokeTauri("set_channel_expander_hold_ms", { channelIndex, holdMs });
}

export async function setChannelExpanderReleaseMs(
  channelIndex: number,
  releaseMs: number,
): Promise<void> {
  await invokeTauri("set_channel_expander_release_ms", {
    channelIndex,
    releaseMs,
  });
}

export async function setChannelExpanderRangeDb(
  channelIndex: number,
  rangeDb: number,
): Promise<void> {
  await invokeTauri("set_channel_expander_range_db", { channelIndex, rangeDb });
}

export async function setChannelExpanderDetectorMode(
  channelIndex: number,
  detectorMode: "Peak" | "Rms",
): Promise<void> {
  await invokeTauri("set_channel_expander_detector_mode", {
    channelIndex,
    detectorMode,
  });
}

export async function setChannelExpanderSidechainHpfHz(
  channelIndex: number,
  frequencyHz: number,
): Promise<void> {
  await invokeTauri("set_channel_expander_sidechain_hpf_hz", {
    channelIndex,
    frequencyHz,
  });
}

export async function setBusCompressorEnabled(
  busIndex: number,
  enabled: boolean,
): Promise<void> {
  await invokeTauri("set_bus_compressor_enabled", { busIndex, enabled });
}

export async function setBusCompressorThresholdDb(
  busIndex: number,
  thresholdDb: number,
): Promise<void> {
  await invokeTauri("set_bus_compressor_threshold_db", {
    busIndex,
    thresholdDb,
  });
}

export async function setBusCompressorRatio(
  busIndex: number,
  ratio: number,
): Promise<void> {
  await invokeTauri("set_bus_compressor_ratio", { busIndex, ratio });
}

export async function setBusCompressorAttackMs(
  busIndex: number,
  attackMs: number,
): Promise<void> {
  await invokeTauri("set_bus_compressor_attack_ms", { busIndex, attackMs });
}

export async function setBusCompressorReleaseMs(
  busIndex: number,
  releaseMs: number,
): Promise<void> {
  await invokeTauri("set_bus_compressor_release_ms", { busIndex, releaseMs });
}

export async function setBusCompressorMakeupDb(
  busIndex: number,
  makeupDb: number,
): Promise<void> {
  await invokeTauri("set_bus_compressor_makeup_db", { busIndex, makeupDb });
}

export async function setBusCompressorDetectorMode(
  busIndex: number,
  detectorMode: "Peak" | "Rms",
): Promise<void> {
  await invokeTauri("set_bus_compressor_detector_mode", {
    busIndex,
    detectorMode,
  });
}

export async function setBusCompressorKneeDb(
  busIndex: number,
  kneeDb: number,
): Promise<void> {
  await invokeTauri("set_bus_compressor_knee_db", { busIndex, kneeDb });
}

export async function setBusCompressorSidechainHpfHz(
  busIndex: number,
  frequencyHz: number,
): Promise<void> {
  await invokeTauri("set_bus_compressor_sidechain_hpf_hz", {
    busIndex,
    frequencyHz,
  });
}

export async function setBusExpanderEnabled(
  busIndex: number,
  enabled: boolean,
): Promise<void> {
  await invokeTauri("set_bus_expander_enabled", { busIndex, enabled });
}

export async function setBusExpanderThresholdDb(
  busIndex: number,
  thresholdDb: number,
): Promise<void> {
  await invokeTauri("set_bus_expander_threshold_db", {
    busIndex,
    thresholdDb,
  });
}

export async function setBusExpanderRatio(
  busIndex: number,
  ratio: number,
): Promise<void> {
  await invokeTauri("set_bus_expander_ratio", { busIndex, ratio });
}

export async function setBusExpanderAttackMs(
  busIndex: number,
  attackMs: number,
): Promise<void> {
  await invokeTauri("set_bus_expander_attack_ms", { busIndex, attackMs });
}

export async function setBusExpanderHoldMs(
  busIndex: number,
  holdMs: number,
): Promise<void> {
  await invokeTauri("set_bus_expander_hold_ms", { busIndex, holdMs });
}

export async function setBusExpanderReleaseMs(
  busIndex: number,
  releaseMs: number,
): Promise<void> {
  await invokeTauri("set_bus_expander_release_ms", { busIndex, releaseMs });
}

export async function setBusExpanderRangeDb(
  busIndex: number,
  rangeDb: number,
): Promise<void> {
  await invokeTauri("set_bus_expander_range_db", { busIndex, rangeDb });
}

export async function setBusExpanderDetectorMode(
  busIndex: number,
  detectorMode: "Peak" | "Rms",
): Promise<void> {
  await invokeTauri("set_bus_expander_detector_mode", {
    busIndex,
    detectorMode,
  });
}

export async function setBusExpanderSidechainHpfHz(
  busIndex: number,
  frequencyHz: number,
): Promise<void> {
  await invokeTauri("set_bus_expander_sidechain_hpf_hz", {
    busIndex,
    frequencyHz,
  });
}
