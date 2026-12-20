use std::sync::atomic::{AtomicBool, AtomicU32, AtomicU64, Ordering};
use std::sync::Arc;

use super::effects::{ChorusParameters, DelayParameters, ReverbParameters};
use serde::{Deserialize, Serialize};

#[derive(Debug)]
pub struct EngineParameters {
    update_reserved: AtomicBool,
    update_revision: AtomicU64,
    channel_parameters: Vec<ChannelParameters>,
    bus_parameters: Vec<BusParameters>,
    master_parameters: MasterParameters,
    monitor_parameters: MonitorParameters,
    reverb: ReverbParameters,
    delay: DelayParameters,
    chorus: ChorusParameters,
}

/// Control-side reservation for a complete mix change. Reserve before fallible
/// work, begin immediately before mutation, then drop after routing publication.
pub struct ParameterUpdate<'a> {
    parameters: &'a EngineParameters,
    started: bool,
}

impl ParameterUpdate<'_> {
    pub fn begin(&mut self) {
        if !self.started {
            self.parameters
                .update_revision
                .fetch_add(1, Ordering::SeqCst);
            self.started = true;
        }
    }
}

impl Drop for ParameterUpdate<'_> {
    fn drop(&mut self) {
        if self.started {
            self.parameters
                .update_revision
                .fetch_add(1, Ordering::SeqCst);
        }
        self.parameters
            .update_reserved
            .store(false, Ordering::Release);
    }
}

macro_rules! copy_atomic_fields {
    ($target:expr, $source:expr; $($field:ident),+ $(,)?) => {
        $( $target.$field.store($source.$field.load(Ordering::Relaxed), Ordering::Relaxed); )+
    };
}

#[derive(Debug)]
pub struct MasterParameters {
    gain_linear_bits: AtomicU32,
    muted: AtomicBool,
    limiter_threshold_db_bits: AtomicU32,
}

#[derive(Debug)]
pub struct MonitorParameters {
    solo_mode_bits: AtomicU32,
    gain_linear_bits: AtomicU32,
    muted: AtomicBool,
}

#[derive(Debug, Clone, Copy, Serialize, Deserialize, PartialEq, Eq, Default)]
#[serde(rename_all = "lowercase")]
#[repr(u32)]
pub enum SoloMode {
    #[default]
    Pfl = 0,
    Afl = 1,
}

impl SoloMode {
    fn from_u32(value: u32) -> Self {
        match value {
            1 => Self::Afl,
            _ => Self::Pfl,
        }
    }
}

#[derive(Debug)]
pub struct BusParameters {
    gain_linear_bits: AtomicU32,
    muted: AtomicBool,
    group_muted: AtomicBool,
    solo: AtomicBool,
    pan_bits: AtomicU32,
    polarity_inverted: AtomicBool,
    compressor: CompressorParameters,
    expander: ExpanderParameters,
    eq_bands: Vec<EqBandParameters>,
}

#[derive(Debug, Clone, Copy, Serialize, Deserialize, PartialEq, Eq)]
#[repr(u32)]
pub enum EqBandType {
    LowShelf = 0,
    Peak = 1,
    HighShelf = 2,
    Notch = 3,
    BandPass = 4,
    LowPass = 5,
    HighPass = 6,
}

impl EqBandType {
    fn from_u32(value: u32) -> Self {
        match value {
            0 => EqBandType::LowShelf,
            1 => EqBandType::Peak,
            2 => EqBandType::HighShelf,
            3 => EqBandType::Notch,
            4 => EqBandType::BandPass,
            5 => EqBandType::LowPass,
            6 => EqBandType::HighPass,
            _ => EqBandType::Peak,
        }
    }
}

#[derive(Debug, Clone, Copy, Serialize, Deserialize, PartialEq, Eq)]
#[repr(u32)]
pub enum CompressorDetectorMode {
    Peak = 0,
    Rms = 1,
}

impl CompressorDetectorMode {
    fn from_u32(value: u32) -> Self {
        match value {
            0 => CompressorDetectorMode::Peak,
            1 => CompressorDetectorMode::Rms,
            _ => CompressorDetectorMode::Peak,
        }
    }
}

#[derive(Debug)]
pub struct EqBandParameters {
    enabled: AtomicBool,
    band_type: AtomicU32,
    frequency_hz_bits: AtomicU32,
    gain_db_bits: AtomicU32,
    q_bits: AtomicU32,
}

#[derive(Debug)]
pub struct CompressorParameters {
    enabled: AtomicBool,
    detector_mode_bits: AtomicU32,
    threshold_db_bits: AtomicU32,
    ratio_bits: AtomicU32,
    attack_ms_bits: AtomicU32,
    release_ms_bits: AtomicU32,
    makeup_db_bits: AtomicU32,
    knee_db_bits: AtomicU32,
    sidechain_hpf_hz_bits: AtomicU32,
}

#[derive(Debug)]
pub struct ExpanderParameters {
    enabled: AtomicBool,
    detector_mode_bits: AtomicU32,
    threshold_db_bits: AtomicU32,
    ratio_bits: AtomicU32,
    attack_ms_bits: AtomicU32,
    hold_ms_bits: AtomicU32,
    release_ms_bits: AtomicU32,
    range_db_bits: AtomicU32,
    sidechain_hpf_hz_bits: AtomicU32,
}

#[derive(Debug)]
pub struct ChannelParameters {
    input_gain_linear_bits: AtomicU32,
    gain_linear_bits: AtomicU32,
    muted: AtomicBool,
    group_muted: AtomicBool,
    solo: AtomicBool,
    pan_bits: AtomicU32,
    polarity_inverted: AtomicBool,
    compressor: CompressorParameters,
    expander: ExpanderParameters,
    eq_bands: Vec<EqBandParameters>,
}

impl EngineParameters {
    pub fn new(channel_count: usize, bus_count: usize) -> Arc<Self> {
        let mut channel_parameters = Vec::with_capacity(channel_count);

        for _ in 0..channel_count {
            channel_parameters.push(ChannelParameters::new());
        }

        let mut bus_parameters = Vec::with_capacity(bus_count);

        for _ in 0..bus_count {
            bus_parameters.push(BusParameters::new());
        }

        Arc::new(Self {
            update_reserved: AtomicBool::new(false),
            update_revision: AtomicU64::new(0),
            channel_parameters,
            bus_parameters,
            master_parameters: MasterParameters::new(),
            monitor_parameters: MonitorParameters::new(),
            reverb: ReverbParameters::new(),
            delay: DelayParameters::new(),
            chorus: ChorusParameters::new(),
        })
    }

    pub fn channel(&self, index: usize) -> Option<&ChannelParameters> {
        self.channel_parameters.get(index)
    }

    pub fn channels(&self) -> &[ChannelParameters] {
        &self.channel_parameters
    }

    pub fn master(&self) -> &MasterParameters {
        &self.master_parameters
    }

    pub fn monitor(&self) -> &MonitorParameters {
        &self.monitor_parameters
    }

    pub fn bus(&self, index: usize) -> Option<&BusParameters> {
        self.bus_parameters.get(index)
    }

    pub fn buses(&self) -> &[BusParameters] {
        &self.bus_parameters
    }

    pub fn reverb(&self) -> &ReverbParameters {
        &self.reverb
    }

    pub fn delay(&self) -> &DelayParameters {
        &self.delay
    }

    pub fn chorus(&self) -> &ChorusParameters {
        &self.chorus
    }

    pub fn prepare_update(&self) -> Result<ParameterUpdate<'_>, &'static str> {
        self.update_reserved
            .compare_exchange(false, true, Ordering::Acquire, Ordering::Relaxed)
            .map_err(|_| "another mixer update is already in progress")?;
        Ok(ParameterUpdate {
            parameters: self,
            started: false,
        })
    }

    pub(crate) fn update_revision(&self) -> u64 {
        self.update_revision.load(Ordering::SeqCst)
    }

    /// Copy into an already allocated DSP snapshot. Raw bits preserve exact
    /// values; no setters, gain conversions, vector growth, or locks are needed.
    pub(crate) fn copy_values_from(&self, source: &Self) {
        debug_assert_eq!(
            self.channel_parameters.len(),
            source.channel_parameters.len()
        );
        debug_assert_eq!(self.bus_parameters.len(), source.bus_parameters.len());
        for (target, source) in self
            .channel_parameters
            .iter()
            .zip(&source.channel_parameters)
        {
            copy_atomic_fields!(target, source;
                input_gain_linear_bits, gain_linear_bits, muted, group_muted,
                solo, pan_bits, polarity_inverted);
            target.compressor.copy_values_from(&source.compressor);
            target.expander.copy_values_from(&source.expander);
            copy_eq(&target.eq_bands, &source.eq_bands);
        }
        for (target, source) in self.bus_parameters.iter().zip(&source.bus_parameters) {
            copy_atomic_fields!(target, source;
                gain_linear_bits, muted, group_muted, solo, pan_bits, polarity_inverted);
            target.compressor.copy_values_from(&source.compressor);
            target.expander.copy_values_from(&source.expander);
            copy_eq(&target.eq_bands, &source.eq_bands);
        }
        copy_atomic_fields!(self.master_parameters, source.master_parameters;
            gain_linear_bits, muted, limiter_threshold_db_bits);
        copy_atomic_fields!(self.monitor_parameters, source.monitor_parameters;
            gain_linear_bits, muted, solo_mode_bits);
        self.reverb.copy_from(&source.reverb);
        self.delay.copy_from(&source.delay);
        self.chorus.copy_from(&source.chorus);
    }
}

fn copy_eq(target: &[EqBandParameters], source: &[EqBandParameters]) {
    debug_assert_eq!(target.len(), source.len());
    for (target, source) in target.iter().zip(source) {
        copy_atomic_fields!(target, source;
            enabled, band_type, frequency_hz_bits, gain_db_bits, q_bits);
    }
}

impl CompressorParameters {
    fn copy_values_from(&self, source: &Self) {
        copy_atomic_fields!(self, source;
            enabled, detector_mode_bits, threshold_db_bits, ratio_bits,
            attack_ms_bits, release_ms_bits, makeup_db_bits, knee_db_bits,
            sidechain_hpf_hz_bits);
    }
}

impl ExpanderParameters {
    fn copy_values_from(&self, source: &Self) {
        copy_atomic_fields!(self, source;
            enabled, detector_mode_bits, threshold_db_bits, ratio_bits,
            attack_ms_bits, hold_ms_bits, release_ms_bits, range_db_bits,
            sidechain_hpf_hz_bits);
    }
}

impl MonitorParameters {
    pub fn new() -> Self {
        Self {
            solo_mode_bits: AtomicU32::new(SoloMode::Pfl as u32),
            gain_linear_bits: AtomicU32::new(1.0_f32.to_bits()),
            muted: AtomicBool::new(false),
        }
    }

    pub fn solo_mode(&self) -> SoloMode {
        SoloMode::from_u32(self.solo_mode_bits.load(Ordering::Relaxed))
    }

    pub fn set_solo_mode(&self, mode: SoloMode) {
        self.solo_mode_bits.store(mode as u32, Ordering::Relaxed);
    }

    pub fn gain_linear(&self) -> f32 {
        f32::from_bits(self.gain_linear_bits.load(Ordering::Relaxed))
    }

    pub fn set_gain_linear(&self, gain: f32) {
        let gain = if gain.is_finite() { gain.max(0.0) } else { 1.0 };
        self.gain_linear_bits
            .store(gain.to_bits(), Ordering::Relaxed);
    }

    pub fn muted(&self) -> bool {
        self.muted.load(Ordering::Relaxed)
    }

    pub fn set_muted(&self, muted: bool) {
        self.muted.store(muted, Ordering::Relaxed);
    }
}

impl Default for MonitorParameters {
    fn default() -> Self {
        Self::new()
    }
}

impl ChannelParameters {
    pub fn new() -> Self {
        Self {
            input_gain_linear_bits: AtomicU32::new(1.0_f32.to_bits()),
            gain_linear_bits: AtomicU32::new(1.0_f32.to_bits()),
            muted: AtomicBool::new(false),
            group_muted: AtomicBool::new(false),
            solo: AtomicBool::new(false),
            pan_bits: AtomicU32::new(0.0_f32.to_bits()),
            polarity_inverted: AtomicBool::new(false),
            compressor: CompressorParameters::new(),
            expander: ExpanderParameters::new(),
            eq_bands: Self::default_eq_bands(),
        }
    }

    pub fn input_gain_linear(&self) -> f32 {
        f32::from_bits(self.input_gain_linear_bits.load(Ordering::Relaxed))
    }

    pub fn set_input_gain_linear(&self, gain: f32) {
        self.input_gain_linear_bits
            .store(gain.max(0.0).to_bits(), Ordering::Relaxed);
    }

    pub fn gain_linear(&self) -> f32 {
        f32::from_bits(self.gain_linear_bits.load(Ordering::Relaxed))
    }

    pub fn set_gain_linear(&self, gain: f32) {
        self.gain_linear_bits
            .store(gain.max(0.0).to_bits(), Ordering::Relaxed);
    }

    pub fn muted(&self) -> bool {
        self.muted.load(Ordering::Relaxed)
    }

    pub fn set_muted(&self, muted: bool) {
        self.muted.store(muted, Ordering::Relaxed);
    }

    pub fn group_muted(&self) -> bool {
        self.group_muted.load(Ordering::Relaxed)
    }

    pub fn set_group_muted(&self, muted: bool) {
        self.group_muted.store(muted, Ordering::Relaxed);
    }

    pub fn solo(&self) -> bool {
        self.solo.load(Ordering::Relaxed)
    }

    pub fn set_solo(&self, solo: bool) {
        self.solo.store(solo, Ordering::Relaxed);
    }

    pub fn pan(&self) -> f32 {
        f32::from_bits(self.pan_bits.load(Ordering::Relaxed))
    }

    pub fn set_pan(&self, pan: f32) {
        let clamped = pan.clamp(-1.0, 1.0);
        self.pan_bits.store(clamped.to_bits(), Ordering::Relaxed);
    }

    pub fn polarity_inverted(&self) -> bool {
        self.polarity_inverted.load(Ordering::Relaxed)
    }

    pub fn set_polarity_inverted(&self, inverted: bool) {
        self.polarity_inverted.store(inverted, Ordering::Relaxed);
    }

    pub fn compressor(&self) -> &CompressorParameters {
        &self.compressor
    }

    pub fn expander(&self) -> &ExpanderParameters {
        &self.expander
    }

    pub fn eq_band(&self, index: usize) -> Option<&EqBandParameters> {
        self.eq_bands.get(index)
    }

    pub fn eq_bands(&self) -> &[EqBandParameters] {
        &self.eq_bands
    }

    fn default_eq_bands() -> Vec<EqBandParameters> {
        let defaults = [
            (EqBandType::HighPass, 100.0),
            (EqBandType::LowShelf, 80.0),
            (EqBandType::Peak, 400.0),
            (EqBandType::Peak, 2_000.0),
            (EqBandType::HighShelf, 8_000.0),
            (EqBandType::LowPass, 18_000.0),
        ];

        defaults
            .iter()
            .take(Self::EQ_BAND_COUNT)
            .map(|(band_type, frequency_hz)| EqBandParameters::new(*band_type, *frequency_hz))
            .collect()
    }

    const EQ_BAND_COUNT: usize = 6;
}

impl Default for ChannelParameters {
    fn default() -> Self {
        Self::new()
    }
}

impl MasterParameters {
    pub fn new() -> Self {
        Self {
            gain_linear_bits: AtomicU32::new(1.0_f32.to_bits()),
            muted: AtomicBool::new(false),
            // Leave headroom for inter-sample peaks and downstream encoding.
            // The limiter itself is sample-peak based, so a 0 dBFS-adjacent
            // ceiling is not a safe broadcast default.
            limiter_threshold_db_bits: AtomicU32::new((-1.0_f32).to_bits()),
        }
    }

    pub fn gain_linear(&self) -> f32 {
        f32::from_bits(self.gain_linear_bits.load(Ordering::Relaxed))
    }

    pub fn set_gain_linear(&self, gain: f32) {
        self.gain_linear_bits
            .store(gain.max(0.0).to_bits(), Ordering::Relaxed);
    }

    pub fn muted(&self) -> bool {
        self.muted.load(Ordering::Relaxed)
    }

    pub fn set_muted(&self, muted: bool) {
        self.muted.store(muted, Ordering::Relaxed);
    }

    pub fn limiter_threshold_db(&self) -> f32 {
        f32::from_bits(self.limiter_threshold_db_bits.load(Ordering::Relaxed))
    }

    pub fn set_limiter_threshold_db(&self, threshold_db: f32) {
        let clamped = threshold_db.clamp(-18.0, 0.0);
        self.limiter_threshold_db_bits
            .store(clamped.to_bits(), Ordering::Relaxed);
    }
}

impl Default for MasterParameters {
    fn default() -> Self {
        Self::new()
    }
}

impl BusParameters {
    pub fn new() -> Self {
        Self {
            gain_linear_bits: AtomicU32::new(1.0_f32.to_bits()),
            muted: AtomicBool::new(false),
            group_muted: AtomicBool::new(false),
            solo: AtomicBool::new(false),
            pan_bits: AtomicU32::new(0.0_f32.to_bits()),
            polarity_inverted: AtomicBool::new(false),
            compressor: CompressorParameters::new(),
            expander: ExpanderParameters::new(),
            eq_bands: ChannelParameters::default_eq_bands(),
        }
    }

    pub fn gain_linear(&self) -> f32 {
        f32::from_bits(self.gain_linear_bits.load(Ordering::Relaxed))
    }

    pub fn set_gain_linear(&self, gain: f32) {
        self.gain_linear_bits
            .store(gain.max(0.0).to_bits(), Ordering::Relaxed);
    }

    pub fn muted(&self) -> bool {
        self.muted.load(Ordering::Relaxed)
    }

    pub fn set_muted(&self, muted: bool) {
        self.muted.store(muted, Ordering::Relaxed);
    }

    pub fn group_muted(&self) -> bool {
        self.group_muted.load(Ordering::Relaxed)
    }

    pub fn set_group_muted(&self, muted: bool) {
        self.group_muted.store(muted, Ordering::Relaxed);
    }

    pub fn solo(&self) -> bool {
        self.solo.load(Ordering::Relaxed)
    }

    pub fn set_solo(&self, solo: bool) {
        self.solo.store(solo, Ordering::Relaxed);
    }

    pub fn pan(&self) -> f32 {
        f32::from_bits(self.pan_bits.load(Ordering::Relaxed))
    }

    pub fn set_pan(&self, pan: f32) {
        let clamped = pan.clamp(-1.0, 1.0);
        self.pan_bits.store(clamped.to_bits(), Ordering::Relaxed);
    }

    pub fn polarity_inverted(&self) -> bool {
        self.polarity_inverted.load(Ordering::Relaxed)
    }

    pub fn set_polarity_inverted(&self, inverted: bool) {
        self.polarity_inverted.store(inverted, Ordering::Relaxed);
    }

    pub fn compressor(&self) -> &CompressorParameters {
        &self.compressor
    }

    pub fn expander(&self) -> &ExpanderParameters {
        &self.expander
    }

    pub fn eq_band(&self, index: usize) -> Option<&EqBandParameters> {
        self.eq_bands.get(index)
    }

    pub fn eq_bands(&self) -> &[EqBandParameters] {
        &self.eq_bands
    }
}

impl Default for BusParameters {
    fn default() -> Self {
        Self::new()
    }
}

impl EqBandParameters {
    pub fn new(band_type: EqBandType, frequency_hz: f32) -> Self {
        Self {
            enabled: AtomicBool::new(false),
            band_type: AtomicU32::new(band_type as u32),
            frequency_hz_bits: AtomicU32::new(
                frequency_hz
                    .clamp(Self::MIN_FREQ_HZ, Self::MAX_FREQ_HZ)
                    .to_bits(),
            ),
            gain_db_bits: AtomicU32::new(0.0_f32.to_bits()),
            q_bits: AtomicU32::new(Self::DEFAULT_Q.to_bits()),
        }
    }

    pub fn enabled(&self) -> bool {
        self.enabled.load(Ordering::Relaxed)
    }

    pub fn set_enabled(&self, enabled: bool) {
        self.enabled.store(enabled, Ordering::Relaxed);
    }

    pub fn band_type(&self) -> EqBandType {
        EqBandType::from_u32(self.band_type.load(Ordering::Relaxed))
    }

    pub fn set_band_type(&self, band_type: EqBandType) {
        self.band_type.store(band_type as u32, Ordering::Relaxed);
    }

    pub fn frequency_hz(&self) -> f32 {
        f32::from_bits(self.frequency_hz_bits.load(Ordering::Relaxed))
    }

    pub fn set_frequency_hz(&self, frequency_hz: f32) {
        let clamped = frequency_hz.clamp(Self::MIN_FREQ_HZ, Self::MAX_FREQ_HZ);
        self.frequency_hz_bits
            .store(clamped.to_bits(), Ordering::Relaxed);
    }

    pub fn gain_db(&self) -> f32 {
        f32::from_bits(self.gain_db_bits.load(Ordering::Relaxed))
    }

    pub fn set_gain_db(&self, gain_db: f32) {
        let clamped = gain_db.clamp(Self::MIN_GAIN_DB, Self::MAX_GAIN_DB);
        self.gain_db_bits
            .store(clamped.to_bits(), Ordering::Relaxed);
    }

    pub fn q(&self) -> f32 {
        f32::from_bits(self.q_bits.load(Ordering::Relaxed))
    }

    pub fn set_q(&self, q: f32) {
        let clamped = q.clamp(Self::MIN_Q, Self::MAX_Q);
        self.q_bits.store(clamped.to_bits(), Ordering::Relaxed);
    }

    const MIN_FREQ_HZ: f32 = 20.0;
    const MAX_FREQ_HZ: f32 = 22_000.0;
    const MIN_GAIN_DB: f32 = -20.0;
    const MAX_GAIN_DB: f32 = 20.0;
    const MIN_Q: f32 = 0.3;
    const MAX_Q: f32 = 10.0;
    const DEFAULT_Q: f32 = 1.0;
}

impl CompressorParameters {
    pub fn new() -> Self {
        Self {
            enabled: AtomicBool::new(false),
            detector_mode_bits: AtomicU32::new(CompressorDetectorMode::Peak as u32),
            threshold_db_bits: AtomicU32::new((-18.0_f32).to_bits()),
            ratio_bits: AtomicU32::new(4.0_f32.to_bits()),
            attack_ms_bits: AtomicU32::new(10.0_f32.to_bits()),
            release_ms_bits: AtomicU32::new(120.0_f32.to_bits()),
            makeup_db_bits: AtomicU32::new(0.0_f32.to_bits()),
            knee_db_bits: AtomicU32::new(0.0_f32.to_bits()),
            sidechain_hpf_hz_bits: AtomicU32::new(80.0_f32.to_bits()),
        }
    }

    pub fn enabled(&self) -> bool {
        self.enabled.load(Ordering::Relaxed)
    }

    pub fn set_enabled(&self, enabled: bool) {
        self.enabled.store(enabled, Ordering::Relaxed);
    }

    pub fn detector_mode(&self) -> CompressorDetectorMode {
        CompressorDetectorMode::from_u32(self.detector_mode_bits.load(Ordering::Relaxed))
    }

    pub fn set_detector_mode(&self, mode: CompressorDetectorMode) {
        self.detector_mode_bits
            .store(mode as u32, Ordering::Relaxed);
    }

    pub fn threshold_db(&self) -> f32 {
        f32::from_bits(self.threshold_db_bits.load(Ordering::Relaxed))
    }

    pub fn set_threshold_db(&self, threshold_db: f32) {
        let clamped = threshold_db.clamp(-60.0, 0.0);
        self.threshold_db_bits
            .store(clamped.to_bits(), Ordering::Relaxed);
    }

    pub fn ratio(&self) -> f32 {
        f32::from_bits(self.ratio_bits.load(Ordering::Relaxed))
    }

    pub fn set_ratio(&self, ratio: f32) {
        let clamped = ratio.clamp(1.0, 20.0);
        self.ratio_bits.store(clamped.to_bits(), Ordering::Relaxed);
    }

    pub fn attack_ms(&self) -> f32 {
        f32::from_bits(self.attack_ms_bits.load(Ordering::Relaxed))
    }

    pub fn set_attack_ms(&self, attack_ms: f32) {
        let clamped = attack_ms.clamp(0.1, 200.0);
        self.attack_ms_bits
            .store(clamped.to_bits(), Ordering::Relaxed);
    }

    pub fn release_ms(&self) -> f32 {
        f32::from_bits(self.release_ms_bits.load(Ordering::Relaxed))
    }

    pub fn set_release_ms(&self, release_ms: f32) {
        let clamped = release_ms.clamp(5.0, 1000.0);
        self.release_ms_bits
            .store(clamped.to_bits(), Ordering::Relaxed);
    }

    pub fn makeup_db(&self) -> f32 {
        f32::from_bits(self.makeup_db_bits.load(Ordering::Relaxed))
    }

    pub fn set_makeup_db(&self, makeup_db: f32) {
        let clamped = makeup_db.clamp(-12.0, 24.0);
        self.makeup_db_bits
            .store(clamped.to_bits(), Ordering::Relaxed);
    }

    pub fn knee_db(&self) -> f32 {
        f32::from_bits(self.knee_db_bits.load(Ordering::Relaxed))
    }

    pub fn set_knee_db(&self, knee_db: f32) {
        let clamped = knee_db.clamp(0.0, 24.0);
        self.knee_db_bits
            .store(clamped.to_bits(), Ordering::Relaxed);
    }

    pub fn sidechain_hpf_hz(&self) -> f32 {
        f32::from_bits(self.sidechain_hpf_hz_bits.load(Ordering::Relaxed))
    }

    pub fn set_sidechain_hpf_hz(&self, frequency_hz: f32) {
        let clamped = frequency_hz.clamp(0.0, 400.0);
        self.sidechain_hpf_hz_bits
            .store(clamped.to_bits(), Ordering::Relaxed);
    }
}

impl Default for CompressorParameters {
    fn default() -> Self {
        Self::new()
    }
}

impl ExpanderParameters {
    pub fn new() -> Self {
        Self {
            enabled: AtomicBool::new(false),
            detector_mode_bits: AtomicU32::new(CompressorDetectorMode::Peak as u32),
            threshold_db_bits: AtomicU32::new((-45.0_f32).to_bits()),
            ratio_bits: AtomicU32::new(2.0_f32.to_bits()),
            attack_ms_bits: AtomicU32::new(5.0_f32.to_bits()),
            hold_ms_bits: AtomicU32::new(40.0_f32.to_bits()),
            release_ms_bits: AtomicU32::new(160.0_f32.to_bits()),
            range_db_bits: AtomicU32::new(40.0_f32.to_bits()),
            sidechain_hpf_hz_bits: AtomicU32::new(80.0_f32.to_bits()),
        }
    }

    pub fn enabled(&self) -> bool {
        self.enabled.load(Ordering::Relaxed)
    }

    pub fn set_enabled(&self, enabled: bool) {
        self.enabled.store(enabled, Ordering::Relaxed);
    }

    pub fn detector_mode(&self) -> CompressorDetectorMode {
        CompressorDetectorMode::from_u32(self.detector_mode_bits.load(Ordering::Relaxed))
    }

    pub fn set_detector_mode(&self, mode: CompressorDetectorMode) {
        self.detector_mode_bits
            .store(mode as u32, Ordering::Relaxed);
    }

    pub fn threshold_db(&self) -> f32 {
        f32::from_bits(self.threshold_db_bits.load(Ordering::Relaxed))
    }

    pub fn set_threshold_db(&self, threshold_db: f32) {
        let clamped = threshold_db.clamp(-80.0, 0.0);
        self.threshold_db_bits
            .store(clamped.to_bits(), Ordering::Relaxed);
    }

    pub fn ratio(&self) -> f32 {
        f32::from_bits(self.ratio_bits.load(Ordering::Relaxed))
    }

    pub fn set_ratio(&self, ratio: f32) {
        let clamped = ratio.clamp(1.0, 20.0);
        self.ratio_bits.store(clamped.to_bits(), Ordering::Relaxed);
    }

    pub fn attack_ms(&self) -> f32 {
        f32::from_bits(self.attack_ms_bits.load(Ordering::Relaxed))
    }

    pub fn set_attack_ms(&self, attack_ms: f32) {
        let clamped = attack_ms.clamp(0.1, 200.0);
        self.attack_ms_bits
            .store(clamped.to_bits(), Ordering::Relaxed);
    }

    pub fn hold_ms(&self) -> f32 {
        f32::from_bits(self.hold_ms_bits.load(Ordering::Relaxed))
    }

    pub fn set_hold_ms(&self, hold_ms: f32) {
        let clamped = hold_ms.clamp(0.0, 500.0);
        self.hold_ms_bits
            .store(clamped.to_bits(), Ordering::Relaxed);
    }

    pub fn release_ms(&self) -> f32 {
        f32::from_bits(self.release_ms_bits.load(Ordering::Relaxed))
    }

    pub fn set_release_ms(&self, release_ms: f32) {
        let clamped = release_ms.clamp(5.0, 1500.0);
        self.release_ms_bits
            .store(clamped.to_bits(), Ordering::Relaxed);
    }

    pub fn range_db(&self) -> f32 {
        f32::from_bits(self.range_db_bits.load(Ordering::Relaxed))
    }

    pub fn set_range_db(&self, range_db: f32) {
        let clamped = range_db.clamp(0.0, 80.0);
        self.range_db_bits
            .store(clamped.to_bits(), Ordering::Relaxed);
    }

    pub fn sidechain_hpf_hz(&self) -> f32 {
        f32::from_bits(self.sidechain_hpf_hz_bits.load(Ordering::Relaxed))
    }

    pub fn set_sidechain_hpf_hz(&self, frequency_hz: f32) {
        let clamped = frequency_hz.clamp(0.0, 400.0);
        self.sidechain_hpf_hz_bits
            .store(clamped.to_bits(), Ordering::Relaxed);
    }
}

impl Default for ExpanderParameters {
    fn default() -> Self {
        Self::new()
    }
}

#[cfg(test)]
mod snapshot_tests {
    use super::*;

    #[test]
    fn reserved_updates_do_not_hide_controls_until_mutation_begins() {
        let parameters = EngineParameters::new(2, 1);
        let reservation = parameters.prepare_update().unwrap();
        assert_eq!(parameters.update_revision(), 0);
        assert!(parameters.prepare_update().is_err());
        drop(reservation);
        assert_eq!(parameters.update_revision(), 0);
        let mut update = parameters.prepare_update().unwrap();
        update.begin();
        assert_eq!(parameters.update_revision(), 1);
        update.begin();
        assert_eq!(parameters.update_revision(), 1);
        drop(update);
        assert_eq!(parameters.update_revision(), 2);
        assert!(parameters.prepare_update().is_ok());
    }

    #[test]
    fn raw_copy_includes_nested_processing_monitor_and_effective_mutes() {
        let source = EngineParameters::new(2, 1);
        let target = EngineParameters::new(2, 1);
        let channel = source.channel(0).unwrap();
        channel.set_input_gain_linear(0.123456);
        channel.set_gain_linear(0.234567);
        channel.set_pan(-0.6);
        channel.set_muted(true);
        channel.set_group_muted(true);
        channel.set_solo(true);
        channel.set_polarity_inverted(true);
        let compressor = channel.compressor();
        compressor.set_enabled(true);
        compressor.set_detector_mode(CompressorDetectorMode::Rms);
        compressor.set_threshold_db(-15.0);
        compressor.set_ratio(8.0);
        compressor.set_attack_ms(20.0);
        compressor.set_release_ms(225.0);
        compressor.set_makeup_db(4.5);
        compressor.set_knee_db(5.0);
        compressor.set_sidechain_hpf_hz(150.0);
        let gate = channel.expander();
        gate.set_enabled(true);
        gate.set_detector_mode(CompressorDetectorMode::Rms);
        gate.set_threshold_db(-42.0);
        gate.set_ratio(3.0);
        gate.set_attack_ms(5.0);
        gate.set_hold_ms(55.0);
        gate.set_release_ms(225.0);
        gate.set_range_db(45.0);
        gate.set_sidechain_hpf_hz(170.0);
        let eq = channel.eq_band(2).unwrap();
        eq.set_enabled(true);
        eq.set_band_type(EqBandType::Notch);
        eq.set_frequency_hz(1234.0);
        eq.set_gain_db(-3.5);
        eq.set_q(4.5);
        let bus = source.bus(0).unwrap();
        bus.set_gain_linear(0.345678);
        bus.set_muted(true);
        bus.set_group_muted(true);
        bus.set_solo(true);
        bus.set_pan(0.7);
        bus.set_polarity_inverted(true);
        bus.compressor.copy_values_from(compressor);
        bus.expander.copy_values_from(gate);
        copy_eq(bus.eq_bands(), channel.eq_bands());
        source.master().set_gain_linear(0.456789);
        source.master().set_muted(true);
        source.master().set_limiter_threshold_db(-5.0);
        source.monitor().set_gain_linear(0.56789);
        source.monitor().set_muted(true);
        source.monitor().set_solo_mode(SoloMode::Afl);
        source
            .reverb()
            .apply(&super::super::effects::ReverbSnapshot {
                enabled: true,
                bus_index: 0,
                decay_seconds: 3.5,
                damping: 0.75,
                return_gain_db: -6.0,
            });

        target.copy_values_from(&source);
        assert_eq!(format!("{source:?}"), format!("{target:?}"));
        let defaults = EngineParameters::new(2, 1);
        target.copy_values_from(&defaults);
        assert_eq!(format!("{defaults:?}"), format!("{target:?}"));
    }
}
