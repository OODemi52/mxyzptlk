use std::sync::atomic::{fence, Ordering};
use std::sync::Arc;

use crate::dsp::compressor::CompressorBank;
use crate::dsp::eq::EqBank;
use crate::dsp::expander::ExpanderBank;
use crate::dsp::limiter::Limiter;
use crate::dsp::reverb::Reverb;
use crate::dsp::rta::RtaAnalyzer;
use crate::dsp::smoothing::Smoother;
use crate::dsp::time_effects::{StereoChorus, StereoDelay};
use crate::io::{InputReceiver, PreparedInput, PreparedSwap, INPUT_SWAP_CAPACITY};
use crate::mixing::buffers::{clear_buffers, clear_stereo_buffers};
use crate::mixing::input::fill_channel_buffers;
use crate::mixing::levels::{
    update_bus_levels, update_channel_levels, update_master_levels,
    update_post_fader_channel_levels,
};
use crate::mixing::master::{apply_master_limiter, interleave_stereo};
use crate::mixing::sends::ChannelSends;
use crate::routing::{RoutingPlan, RoutingState, SendTapPoint};
use crate::signal::details::MeterView;
use crate::signal::SignalState;
use crate::state::{EngineConfiguration, EngineParameters, SoloMode};

const GAIN_SMOOTH_MS: f32 = 10.0;
const SWITCH_SMOOTH_MS: f32 = 5.0;

mod stereo;
use stereo::StereoRouting;

/// One engine-rate frame containing the independent program and monitor paths.
///
/// A single audio callback must consume this frame. A second hardware output
/// should receive `monitor` through a FIFO rather than calling the engine again.
#[derive(Clone, Copy, Debug, Default, PartialEq)]
pub struct OutputFrame {
    pub program: [f32; 2],
    pub monitor: [f32; 2],
}

/// The audio processor and its preallocated working state.
pub struct Engine {
    configuration: EngineConfiguration,
    parameters: Arc<EngineParameters>,
    active_parameters: Arc<EngineParameters>,
    parameter_scratch: Arc<EngineParameters>,
    signal_state: SignalState,
    routing: Arc<RoutingState>,
    active_routing: RoutingPlan,
    routing_scratch: RoutingPlan,
    input: Option<PreparedInput>,
    pending_input: Option<PreparedInput>,
    retired_input: Option<PreparedInput>,
    input_fade: Smoother,
    input_gains: Vec<f32>,
    input_fading_out: bool,
    input_swap_id: u64,
    input_swapper: InputReceiver,
    program_gain: Smoother,
    program_input_id: u64,
    last_input_was_playback: bool,
    limiter: Limiter,
    compressor: CompressorBank,
    bus_compressor: CompressorBank,
    expander: ExpanderBank,
    bus_expander: ExpanderBank,
    channel_eq: EqBank,
    bus_eq: EqBank,
    rta: RtaAnalyzer,
    reverb: Reverb,
    delay: StereoDelay,
    chorus: StereoChorus,
    channel_smoothing: Vec<ChannelSmoothing>,
    channel_sends: Vec<ChannelSends>,
    bus_smoothing: Vec<BusSmoothing>,
    master_smoothing: MasterSmoothing,
    channel_buffers: Vec<Vec<f32>>,
    bus_buffers: Vec<Vec<f32>>,
    master_left: Vec<f32>,
    master_right: Vec<f32>,
    pfl_left: Vec<f32>,
    pfl_right: Vec<f32>,
    afl_left: Vec<f32>,
    afl_right: Vec<f32>,
    monitor_left: Vec<f32>,
    monitor_right: Vec<f32>,
    program_interleaved: Vec<f32>,
    monitor_interleaved: Vec<f32>,
    output_cursor: usize,
    program_period_frames: usize,
}

pub struct EngineHandle {
    pub configuration: EngineConfiguration,
    pub parameters: Arc<EngineParameters>,
    pub signal_state: SignalState,
    pub routing: Arc<RoutingState>,
}

struct ChannelSmoothing {
    input_gain: Smoother,
    polarity: Smoother,
    fader: Smoother,
    mute: Smoother,
    stereo: StereoRouting,
}

struct BusSmoothing {
    polarity: Smoother,
    fader: Smoother,
    mute: Smoother,
    stereo: StereoRouting,
}

struct MasterSmoothing {
    fader: Smoother,
    mute: Smoother,
    monitor_fader: Smoother,
    monitor_mute: Smoother,
    solo_blend: Smoother,
    mode_blend: Smoother,
}

impl ChannelSmoothing {
    fn new(sample_rate: u32, block_size: usize) -> Self {
        Self {
            input_gain: Smoother::new(1.0, sample_rate, GAIN_SMOOTH_MS),
            polarity: Smoother::new(1.0, sample_rate, GAIN_SMOOTH_MS),
            fader: Smoother::new(1.0, sample_rate, GAIN_SMOOTH_MS),
            mute: Smoother::new(1.0, sample_rate, SWITCH_SMOOTH_MS),
            stereo: StereoRouting::new(sample_rate, block_size),
        }
    }
}

impl BusSmoothing {
    fn new(sample_rate: u32, block_size: usize) -> Self {
        Self {
            polarity: Smoother::new(1.0, sample_rate, GAIN_SMOOTH_MS),
            fader: Smoother::new(1.0, sample_rate, GAIN_SMOOTH_MS),
            mute: Smoother::new(1.0, sample_rate, SWITCH_SMOOTH_MS),
            stereo: StereoRouting::new(sample_rate, block_size),
        }
    }
}

impl MasterSmoothing {
    fn new(sample_rate: u32) -> Self {
        Self {
            fader: Smoother::new(1.0, sample_rate, GAIN_SMOOTH_MS),
            mute: Smoother::new(1.0, sample_rate, SWITCH_SMOOTH_MS),
            monitor_fader: Smoother::new(1.0, sample_rate, GAIN_SMOOTH_MS),
            monitor_mute: Smoother::new(1.0, sample_rate, SWITCH_SMOOTH_MS),
            solo_blend: Smoother::new(0.0, sample_rate, SWITCH_SMOOTH_MS),
            mode_blend: Smoother::new(0.0, sample_rate, SWITCH_SMOOTH_MS),
        }
    }
}

impl Engine {
    pub fn new(configuration: EngineConfiguration, input_swapper: InputReceiver) -> Self {
        let channel_count = configuration.channel_count.clamp(1, 32);
        let bus_count = configuration.bus_count.clamp(1, 32);
        let block_size = configuration.block_size.max(1);

        let channel_buffers = (0..channel_count).map(|_| vec![0.0; block_size]).collect();
        let bus_buffers = (0..bus_count).map(|_| vec![0.0; block_size]).collect();

        let parameters = EngineParameters::new(channel_count, bus_count);
        let signal_state = SignalState::new(channel_count, bus_count);
        let routing_plan = RoutingPlan::new(channel_count, bus_count);
        let active_routing = routing_plan.clone();
        let routing_scratch = routing_plan.clone();
        let routing = Arc::new(RoutingState::new(routing_plan));

        let channel_eq_band_count = parameters
            .channels()
            .first()
            .map(|channel| channel.eq_bands().len())
            .unwrap_or(0);
        let bus_eq_band_count = parameters
            .buses()
            .first()
            .map(|bus| bus.eq_bands().len())
            .unwrap_or(0);
        let rta = RtaAnalyzer::new(signal_state.rta.clone(), configuration.sample_rate);
        let interleaved_len = block_size * 2;

        Self {
            configuration: EngineConfiguration {
                channel_count,
                bus_count,
                block_size,
                ..configuration
            },
            parameters,
            active_parameters: EngineParameters::new(channel_count, bus_count),
            parameter_scratch: EngineParameters::new(channel_count, bus_count),
            signal_state,
            routing,
            active_routing,
            routing_scratch,
            input: None,
            pending_input: None,
            retired_input: None,
            input_fade: Smoother::new(0.0, configuration.sample_rate, SWITCH_SMOOTH_MS),
            input_gains: vec![0.0; block_size],
            input_fading_out: false,
            input_swap_id: 0,
            input_swapper,
            program_gain: Smoother::new(1.0, configuration.sample_rate, SWITCH_SMOOTH_MS),
            program_input_id: 0,
            last_input_was_playback: false,
            limiter: Limiter::with_sample_rate(0.98, configuration.sample_rate),
            compressor: CompressorBank::new(channel_count, configuration.sample_rate),
            bus_compressor: CompressorBank::new(bus_count, configuration.sample_rate),
            expander: ExpanderBank::new(channel_count, configuration.sample_rate),
            bus_expander: ExpanderBank::new(bus_count, configuration.sample_rate),
            channel_eq: EqBank::new(
                channel_count,
                channel_eq_band_count,
                configuration.sample_rate,
            ),
            bus_eq: EqBank::new(bus_count, bus_eq_band_count, configuration.sample_rate),
            rta,
            reverb: Reverb::new(configuration.sample_rate),
            delay: StereoDelay::new(configuration.sample_rate),
            chorus: StereoChorus::new(configuration.sample_rate),
            channel_smoothing: (0..channel_count)
                .map(|_| ChannelSmoothing::new(configuration.sample_rate, block_size))
                .collect(),
            channel_sends: (0..channel_count)
                .map(|_| ChannelSends::new(bus_count, configuration.sample_rate))
                .collect(),
            bus_smoothing: (0..bus_count)
                .map(|_| BusSmoothing::new(configuration.sample_rate, block_size))
                .collect(),
            master_smoothing: MasterSmoothing::new(configuration.sample_rate),
            channel_buffers,
            bus_buffers,
            master_left: vec![0.0; block_size],
            master_right: vec![0.0; block_size],
            pfl_left: vec![0.0; block_size],
            pfl_right: vec![0.0; block_size],
            afl_left: vec![0.0; block_size],
            afl_right: vec![0.0; block_size],
            monitor_left: vec![0.0; block_size],
            monitor_right: vec![0.0; block_size],
            program_interleaved: vec![0.0; interleaved_len],
            monitor_interleaved: vec![0.0; interleaved_len],
            output_cursor: interleaved_len,
            program_period_frames: block_size,
        }
    }

    pub fn handle(&self) -> EngineHandle {
        EngineHandle {
            configuration: self.configuration,
            parameters: self.parameters.clone(),
            signal_state: self.signal_state.clone(),
            routing: self.routing.clone(),
        }
    }

    /// Program-path DSP delay in engine-rate frames; block buffering is handled
    /// by the caller.
    pub fn latency_frames(&self) -> usize {
        self.limiter.latency_frames()
    }

    fn refresh_controls(&mut self) {
        let revision = self.parameters.update_revision();
        if revision & 1 != 0 {
            return;
        }
        self.parameter_scratch.copy_values_from(&self.parameters);
        // Force a complete routing read, including when its own revision did
        // not change. A busy publisher must defer BOTH parameters and routing.
        if self
            .routing
            .refresh_realtime(&mut self.routing_scratch, u64::MAX)
            .is_none()
        {
            return;
        }
        fence(Ordering::SeqCst);
        if revision != self.parameters.update_revision() {
            return;
        }
        std::mem::swap(&mut self.active_parameters, &mut self.parameter_scratch);
        std::mem::swap(&mut self.active_routing, &mut self.routing_scratch);
    }

    fn process_block(&mut self) {
        self.apply_input_swaps();

        let is_playback = self
            .input
            .as_ref()
            .is_some_and(|input| input.source.is_playback());
        if self.last_input_was_playback && !is_playback {
            // Private playback filled these processors even with program gated
            // off. Flush its history before a live/empty source reopens program.
            // Do this at the next block's start: finish_input_transition runs
            // before the preceding block has passed through the limiter.
            self.reset_processing_history();
        }
        self.last_input_was_playback = is_playback;

        let input_id = self.input.as_ref().map_or(0, |input| input.swap_id);
        // A clear has a real generation but no active source identity. Keep
        // those distinct: a stalled retirement can temporarily leave input
        // empty before a pending source of that same generation is admitted.
        let input_generation = self
            .input
            .as_ref()
            .map_or(self.input_swap_id, |input| input.swap_id);
        let pending_monitor_only = self.input.is_none()
            && self
                .pending_input
                .as_ref()
                .is_some_and(|input| !input.source.program_enabled());
        let program_enabled = !pending_monitor_only
            && self
                .input
                .as_ref()
                .is_none_or(|input| input.source.program_enabled());
        if input_id != self.program_input_id {
            if !program_enabled {
                // New playback sources are monitor-only unless explicitly
                // armed. Never leak their first samples through the previous
                // live source's still-open program gate.
                self.program_gain =
                    Smoother::new(0.0, self.configuration.sample_rate, SWITCH_SMOOTH_MS);
            }
            self.program_input_id = input_id;
        }
        self.program_gain
            .set_target(if program_enabled { 1.0 } else { 0.0 });

        self.refresh_controls();

        let (input_present, input_channels) = self
            .input
            .as_ref()
            .map(|input| (true, input.source.format.channels))
            .unwrap_or((false, 0));
        let input_connected = input_present && !self.input_fading_out;
        self.signal_state.input_status.set_status(
            input_connected,
            if input_connected { input_channels } else { 0 },
        );

        let routing = &self.active_routing;
        let meter_view = self.signal_state.details.view();
        let (reader, resampler) = match self.input.as_mut() {
            Some(input) => {
                input
                    .resampler
                    .set_output_period(self.program_period_frames);
                input
                    .resampler
                    .meter_inputs(meter_view == MeterView::Io && input_connected);
                (Some(&mut input.source), Some(&mut input.resampler))
            }
            None => (None, None),
        };
        fill_channel_buffers(
            reader,
            resampler,
            &mut self.channel_buffers,
            &routing.channel_sources,
            self.configuration.block_size,
            self.configuration.channel_count,
        );
        if !self.input_fade.is_settled() || self.input_fade.current() != 1.0 {
            self.input_fade.fill(&mut self.input_gains);
            for buffer in &mut self.channel_buffers {
                for (sample, gain) in buffer.iter_mut().zip(&self.input_gains) {
                    *sample *= *gain;
                }
            }
        }

        clear_buffers(&mut self.bus_buffers);
        clear_stereo_buffers(&mut self.master_left, &mut self.master_right);
        clear_stereo_buffers(&mut self.pfl_left, &mut self.pfl_right);
        clear_stereo_buffers(&mut self.afl_left, &mut self.afl_right);

        let any_solo = self
            .active_parameters
            .channels()
            .iter()
            .any(|channel| channel.solo())
            || self.active_parameters.buses().iter().any(|bus| bus.solo());
        let rta_target = self.signal_state.rta.target();

        for (index, channel) in self.active_parameters.channels().iter().enumerate() {
            let buffer = &mut self.channel_buffers[index];
            let route = &routing.channel_routes[index];
            let smoothing = &mut self.channel_smoothing[index];
            let sends = &mut self.channel_sends[index];
            sends.update(route);

            smoothing.input_gain.set_target(channel.input_gain_linear());
            apply_smoothed_gain(buffer, &mut smoothing.input_gain);
            smoothing
                .polarity
                .set_target(if channel.polarity_inverted() {
                    -1.0
                } else {
                    1.0
                });
            apply_smoothed_gain(buffer, &mut smoothing.polarity);

            sends.route_tap(buffer, SendTapPoint::PreEq, &mut self.bus_buffers);

            let expander_reduction_db =
                self.expander
                    .process_channel(index, buffer, channel.expander());
            self.signal_state
                .expander
                .set_channel_reduction_db(index, expander_reduction_db);

            self.channel_eq
                .process_channel(index, buffer, channel.eq_bands());
            sends.route_tap(buffer, SendTapPoint::PostEq, &mut self.bus_buffers);

            let compressor_reduction_db =
                self.compressor
                    .process_channel(index, buffer, channel.compressor());
            self.signal_state
                .compressor
                .set_channel_reduction_db(index, compressor_reduction_db);

            if input_connected
                && rta_target.kind == crate::signal::rta::RtaTargetKind::Channel
                && rta_target.index as usize == index
            {
                self.rta.process_target(rta_target, buffer);
            }
            update_channel_levels(&self.signal_state.levels, index, buffer);

            smoothing.stereo.mix_pfl(
                channel.solo(),
                buffer,
                &mut self.pfl_left,
                &mut self.pfl_right,
            );

            let muted = channel.muted() || channel.group_muted();
            smoothing.mute.set_target(if muted { 0.0 } else { 1.0 });
            apply_smoothed_gain(buffer, &mut smoothing.mute);
            sends.route_tap(buffer, SendTapPoint::PreFader, &mut self.bus_buffers);

            smoothing.fader.set_target(channel.gain_linear());
            apply_smoothed_gain(buffer, &mut smoothing.fader);
            update_post_fader_channel_levels(&self.signal_state.levels, index, buffer);
        }

        for (index, buffer) in self.channel_buffers.iter().enumerate() {
            let route = &routing.channel_routes[index];
            let channel = &self.active_parameters.channels()[index];
            let smoothing = &mut self.channel_smoothing[index];
            smoothing.stereo.mix_output(
                buffer,
                channel.pan(),
                route.to_master,
                [&mut self.master_left, &mut self.master_right],
                [&mut self.afl_left, &mut self.afl_right],
            );

            self.channel_sends[index].route_tap(
                buffer,
                SendTapPoint::PostFader,
                &mut self.bus_buffers,
            );
        }

        for (index, bus_buffer) in self.bus_buffers.iter_mut().enumerate() {
            let Some(bus) = self.active_parameters.bus(index) else {
                continue;
            };
            let Some(bus_route) = routing.buses.get(index) else {
                continue;
            };
            let smoothing = &mut self.bus_smoothing[index];

            let expander_reduction_db =
                self.bus_expander
                    .process_channel(index, bus_buffer, bus.expander());
            self.signal_state
                .expander
                .set_bus_reduction_db(index, expander_reduction_db);
            self.bus_eq
                .process_channel(index, bus_buffer, bus.eq_bands());
            let compressor_reduction_db =
                self.bus_compressor
                    .process_channel(index, bus_buffer, bus.compressor());
            self.signal_state
                .compressor
                .set_bus_reduction_db(index, compressor_reduction_db);
            smoothing
                .polarity
                .set_target(if bus.polarity_inverted() { -1.0 } else { 1.0 });
            apply_smoothed_gain(bus_buffer, &mut smoothing.polarity);

            if rta_target.kind == crate::signal::rta::RtaTargetKind::Bus
                && rta_target.index as usize == index
            {
                self.rta.process_target(rta_target, bus_buffer);
            }

            smoothing.stereo.mix_pfl(
                bus.solo(),
                bus_buffer,
                &mut self.pfl_left,
                &mut self.pfl_right,
            );

            let muted = bus.muted() || bus.group_muted();
            smoothing.mute.set_target(if muted { 0.0 } else { 1.0 });
            apply_smoothed_gain(bus_buffer, &mut smoothing.mute);
            smoothing.fader.set_target(bus.gain_linear());
            apply_smoothed_gain(bus_buffer, &mut smoothing.fader);
            update_bus_levels(&self.signal_state.levels, index, bus_buffer, 1.0, false);

            smoothing.stereo.mix_output(
                bus_buffer,
                bus.pan(),
                bus_route.to_master,
                [&mut self.master_left, &mut self.master_right],
                [&mut self.afl_left, &mut self.afl_right],
            );
        }

        let reverb_parameters = self.active_parameters.reverb();
        let meter_fx = meter_view == MeterView::Fx;
        let mut reverb_peaks = [0.0; 2];
        let mut delay_peaks = [0.0; 2];
        let mut chorus_peaks = [0.0; 2];
        self.reverb.add_return_with_meter(
            self.bus_buffers
                .get(reverb_parameters.bus_index())
                .map(Vec::as_slice),
            &mut self.master_left,
            &mut self.master_right,
            reverb_parameters,
            meter_fx.then_some(&mut reverb_peaks),
        );

        // The two new returns use post-fader buses. Restoring a direct
        // route silences the return instead of doubling the dry signal.
        let feed = |index: usize| {
            routing
                .buses
                .get(index)
                .filter(|bus| !bus.to_master)
                .and_then(|_| self.bus_buffers.get(index))
                .map(Vec::as_slice)
        };
        let delay = self.active_parameters.delay().snapshot();
        self.delay.add_return_with_meter(
            feed(delay.bus_index),
            &mut self.master_left,
            &mut self.master_right,
            delay,
            meter_fx.then_some(&mut delay_peaks),
        );
        let chorus = self.active_parameters.chorus().snapshot();
        self.chorus.add_return_with_meter(
            feed(chorus.bus_index),
            &mut self.master_left,
            &mut self.master_right,
            chorus,
            meter_fx.then_some(&mut chorus_peaks),
        );
        if meter_fx {
            self.signal_state
                .details
                .publish_fx(reverb_peaks, delay_peaks, chorus_peaks);
        }

        self.finish_input_transition();

        self.master_smoothing
            .fader
            .set_target(self.active_parameters.master().gain_linear());
        self.master_smoothing
            .mute
            .set_target(if self.active_parameters.master().muted() {
                0.0
            } else {
                1.0
            });
        for sample_index in 0..self.master_left.len() {
            let gain =
                self.master_smoothing.fader.next_value() * self.master_smoothing.mute.next_value();
            self.master_left[sample_index] *= gain;
            self.master_right[sample_index] *= gain;
        }

        self.limiter.set_threshold(db_to_linear(
            self.active_parameters.master().limiter_threshold_db(),
        ));
        apply_master_limiter(
            &mut self.limiter,
            &mut self.master_left,
            &mut self.master_right,
            &self.signal_state.limiter,
        );

        if rta_target.kind == crate::signal::rta::RtaTargetKind::Master {
            self.rta
                .process_target_stereo(rta_target, &self.master_left, &self.master_right);
        }
        update_master_levels(
            &self.signal_state.levels,
            &self.master_left,
            &self.master_right,
        );

        self.render_monitor(any_solo);
        interleave_stereo(
            &self.master_left,
            &self.master_right,
            &mut self.program_interleaved,
        );
        // Form the monitor from the complete processed mix first. Playback
        // program arming is independent of PFL/AFL, monitor level and mute.
        // Recheck pending intent after reading the mix and processing the block:
        // a new source/profile can arrive after the initial source check. Keep
        // this block's original generation even if its fade completed above.
        // An empty input can still await monitor-only admission behind a full
        // retirement queue. Its generation already matches the intent marker,
        // and admission may happen above, so retain the block-start condition.
        if pending_monitor_only || self.input_swapper.monitor_only_after(input_generation) {
            self.program_gain =
                Smoother::new(0.0, self.configuration.sample_rate, SWITCH_SMOOTH_MS);
        }
        for frame in self.program_interleaved.as_chunks_mut::<2>().0 {
            let gain = self.program_gain.next_value();
            frame[0] *= gain;
            frame[1] *= gain;
        }
        interleave_stereo(
            &self.monitor_left,
            &self.monitor_right,
            &mut self.monitor_interleaved,
        );
        if meter_view == MeterView::Io {
            // Program can be silent while Main LR and Monitor carry private playback.
            let inputs = self
                .input
                .as_ref()
                .filter(|_| input_connected)
                .map_or(&[][..], |input| input.resampler.input_peaks());
            self.signal_state.details.publish_io(
                inputs,
                &self.program_interleaved,
                &self.monitor_interleaved,
            );
        }

        if !input_connected {
            self.clear_input_signal_meters();
        }
    }

    fn reset_processing_history(&mut self) {
        self.channel_eq.reset();
        self.bus_eq.reset();
        self.compressor.reset();
        self.bus_compressor.reset();
        self.expander.reset();
        self.bus_expander.reset();
        self.reverb.reset();
        self.delay.reset();
        self.chorus.reset();
        self.limiter.reset();
        self.rta.reset();
    }

    /// The output stream reports its callback duration in engine-rate frames.
    pub fn set_program_period_frames(&mut self, frames: usize) {
        self.program_period_frames = frames.max(self.configuration.block_size);
    }

    /// Called only after retiring the Program device. The file reader retains
    /// its queue, rate converter and transport clock. Already-rendered frames
    /// belong to the previous output device regardless of the current source.
    pub fn suspend_live_input(&mut self) {
        self.program_period_frames = self.configuration.block_size;
        if let Some(input) = &mut self.input {
            if input.source.suspend_live() {
                input.resampler.reset_live();
            }
        }
        // An input clear can finish before the limiter and effects drain.
        // Playback may also be disarmed while the engine is stopped. Start
        // closed so a prior open gate cannot fade out over private playback.
        self.output_cursor = self.program_interleaved.len();
        self.program_gain = Smoother::new(0.0, self.configuration.sample_rate, SWITCH_SMOOTH_MS);
        self.reset_processing_history();
        self.clear_input_signal_meters();
        self.signal_state.details.clear();
        for index in 0..self.configuration.bus_count {
            self.signal_state.levels.set_bus(index, 0.0, 0.0);
            self.signal_state
                .compressor
                .set_bus_reduction_db(index, 0.0);
            self.signal_state.expander.set_bus_reduction_db(index, 0.0);
        }
        self.signal_state.levels.set_master(0.0, 0.0, 0.0, 0.0);
        self.signal_state.limiter.set_master_reduction_db(0.0);
    }

    fn apply_input_swaps(&mut self) {
        if !self.input_swapper.retire(&mut self.retired_input) {
            return;
        }

        // A newer source can be waiting on the control side while output was
        // stopped. Fade the obsolete input now rather than replaying its old
        // queued audio until the manager can publish the newest source.
        if self.input_swap_id < self.input_swapper.latest_id() && self.input.is_some() {
            self.input_fading_out = true;
            self.input_fade.set_target(0.0);
        }

        // Bound work even when control updates arrive concurrently. Retiring
        // replaced inputs back to the manager also never waits or frees here.
        for _ in 0..INPUT_SWAP_CAPACITY {
            let Some(swap) = self.input_swapper.next() else {
                break;
            };
            let latest_id = self.input_swap_id.max(self.input_swapper.latest_id());
            match swap {
                PreparedSwap::Set { swap_id, input } if swap_id >= latest_id => {
                    self.input_swap_id = swap_id;
                    self.retired_input = self.pending_input.take();
                    if self.input.is_some() {
                        self.pending_input = Some(input);
                        self.input_fading_out = true;
                        self.input_fade.set_target(0.0);
                    } else {
                        self.start_input(input);
                    }
                }
                PreparedSwap::Clear { swap_id } if swap_id >= latest_id => {
                    self.input_swap_id = swap_id;
                    self.retired_input = self.pending_input.take();
                    if self.input.is_some() {
                        self.input_fading_out = true;
                        self.input_fade.set_target(0.0);
                    } else {
                        self.input_fading_out = false;
                        self.input_fade =
                            Smoother::new(0.0, self.configuration.sample_rate, SWITCH_SMOOTH_MS);
                    }

                    if self.signal_state.rta.target().kind
                        == crate::signal::rta::RtaTargetKind::Channel
                    {
                        self.rta.reset();
                    }
                }
                PreparedSwap::Set { input, .. } => self.retired_input = Some(input),
                PreparedSwap::Clear { .. } => {}
            }
            if !self.input_swapper.retire(&mut self.retired_input) {
                break;
            }
        }
    }

    fn start_input(&mut self, input: PreparedInput) {
        self.input = Some(input);
        self.input_fading_out = false;
        self.input_fade = Smoother::new(0.0, self.configuration.sample_rate, SWITCH_SMOOTH_MS);
        self.input_fade.set_target(1.0);

        if self.signal_state.rta.target().kind == crate::signal::rta::RtaTargetKind::Channel {
            self.rta.reset();
        }
    }

    fn finish_input_transition(&mut self) {
        if !self.input_fading_out || !self.input_fade.is_settled() {
            return;
        }

        if !self.input_swapper.retire(&mut self.retired_input) {
            return;
        }
        self.retired_input = self.input.take();
        if !self.input_swapper.retire(&mut self.retired_input) {
            return;
        }
        self.input_fading_out = false;
        if let Some(input) = self.pending_input.take() {
            if input.swap_id >= self.input_swapper.latest_id() {
                self.start_input(input);
            } else {
                self.retired_input = Some(input);
                self.input_swapper.retire(&mut self.retired_input);
            }
        }
    }

    fn clear_input_signal_meters(&self) {
        for index in 0..self.configuration.channel_count {
            self.signal_state.levels.set_channel(index, 0.0, 0.0);
            self.signal_state
                .levels
                .set_channel_post_fader(index, 0.0, 0.0);
            self.signal_state
                .compressor
                .set_channel_reduction_db(index, 0.0);
            self.signal_state
                .expander
                .set_channel_reduction_db(index, 0.0);
        }
    }

    fn render_monitor(&mut self, any_solo: bool) {
        self.master_smoothing
            .solo_blend
            .set_target(if any_solo { 1.0 } else { 0.0 });
        self.master_smoothing.mode_blend.set_target(
            if self.active_parameters.monitor().solo_mode() == SoloMode::Afl {
                1.0
            } else {
                0.0
            },
        );
        self.master_smoothing
            .monitor_fader
            .set_target(self.active_parameters.monitor().gain_linear());
        self.master_smoothing.monitor_mute.set_target(
            if self.active_parameters.monitor().muted() {
                0.0
            } else {
                1.0
            },
        );

        for index in 0..self.monitor_left.len() {
            let mode = self.master_smoothing.mode_blend.next_value();
            let solo = self.master_smoothing.solo_blend.next_value();
            let solo_left = lerp(self.pfl_left[index], self.afl_left[index], mode);
            let solo_right = lerp(self.pfl_right[index], self.afl_right[index], mode);
            let gain = self.master_smoothing.monitor_fader.next_value()
                * self.master_smoothing.monitor_mute.next_value();
            self.monitor_left[index] = lerp(self.master_left[index], solo_left, solo) * gain;
            self.monitor_right[index] = lerp(self.master_right[index], solo_right, solo) * gain;
        }
    }

    /// Produce the next program and monitor frame in lockstep.
    pub fn next_output_frame(&mut self) -> OutputFrame {
        if self.output_cursor >= self.program_interleaved.len() {
            self.process_block();
            self.output_cursor = 0;
        }

        let index = self.output_cursor;
        self.output_cursor += 2;
        OutputFrame {
            program: [
                self.program_interleaved[index],
                self.program_interleaved[index + 1],
            ],
            monitor: [
                self.monitor_interleaved[index],
                self.monitor_interleaved[index + 1],
            ],
        }
    }

    /// Compatibility helper for callers that only need the program output.
    pub fn next_stereo_frame(&mut self) -> (f32, f32) {
        let frame = self.next_output_frame();
        (frame.program[0], frame.program[1])
    }
}

fn apply_smoothed_gain(buffer: &mut [f32], smoother: &mut Smoother) {
    if smoother.is_settled() {
        let gain = smoother.current();
        if gain != 1.0 {
            for sample in buffer {
                *sample *= gain;
            }
        }
        return;
    }
    for sample in buffer {
        *sample *= smoother.next_value();
    }
}

fn lerp(start: f32, end: f32, amount: f32) -> f32 {
    start + (end - start) * amount.clamp(0.0, 1.0)
}

fn db_to_linear(db: f32) -> f32 {
    if db.is_finite() {
        10.0_f32.powf(db / 20.0).clamp(0.0, 1.0)
    } else {
        1.0
    }
}

#[cfg(test)]
mod tests {
    use super::{Engine, OutputFrame};
    use crate::io::{
        input_swap_channel, input_tap, playback_tap, InputController, InputFormat, InputSwap,
        PlaybackClock,
    };
    use crate::routing::{BusId, ChannelSource, SendTapPoint};
    use crate::signal::details::{MeterDetails, MeterView};
    use crate::signal::rta::RtaTargetKind;
    use crate::state::{EngineConfiguration, EqBandType, ReverbSnapshot, SoloMode};
    use std::panic::{catch_unwind, AssertUnwindSafe};
    use std::sync::Arc;

    const SAMPLE_RATE: u32 = 48_000;
    const BLOCK_SIZE: usize = 64;

    #[test]
    fn an_unfinished_recall_keeps_the_complete_previous_mix() {
        let mut engine = engine_with_input(&[0.2; 2_048]);
        engine.refresh_controls();
        let parameters = engine.parameters.clone();
        let routing = engine.routing.clone();
        let mut route = routing.write().unwrap();
        let mut update = parameters.prepare_update().unwrap();
        update.begin();
        parameters.channel(0).unwrap().set_gain_linear(0.25);
        parameters
            .channel(0)
            .unwrap()
            .eq_band(2)
            .unwrap()
            .set_gain_db(6.0);
        parameters.master().set_muted(true);
        parameters.monitor().set_gain_linear(0.5);
        route.channel_routes[0].to_master = false;

        engine.process_block();
        assert_eq!(
            engine.active_parameters.channel(0).unwrap().gain_linear(),
            1.0
        );
        assert_eq!(
            engine
                .active_parameters
                .channel(0)
                .unwrap()
                .eq_band(2)
                .unwrap()
                .gain_db(),
            0.0
        );
        assert!(!engine.active_parameters.master().muted());
        assert_eq!(engine.active_parameters.monitor().gain_linear(), 1.0);
        assert!(engine.active_routing.channel_routes[0].to_master);

        drop(route);
        engine.refresh_controls();
        assert_eq!(
            engine.active_parameters.channel(0).unwrap().gain_linear(),
            1.0
        );
        assert!(engine.active_routing.channel_routes[0].to_master);

        drop(update);
        engine.refresh_controls();
        assert_eq!(
            engine.active_parameters.channel(0).unwrap().gain_linear(),
            0.25
        );
        assert_eq!(
            engine
                .active_parameters
                .channel(0)
                .unwrap()
                .eq_band(2)
                .unwrap()
                .gain_db(),
            6.0
        );
        assert!(engine.active_parameters.master().muted());
        assert_eq!(engine.active_parameters.monitor().gain_linear(), 0.5);
        assert!(!engine.active_routing.channel_routes[0].to_master);
    }

    #[test]
    fn concurrent_recalls_never_mix_parameter_and_route_revisions() {
        let mut engine = engine_with_input(&[0.0; 1]);
        engine.refresh_controls();
        let parameters = engine.parameters.clone();
        let routing = engine.routing.clone();
        std::thread::scope(|scope| {
            let writer = scope.spawn(|| {
                for index in 0..2_000 {
                    let old = index % 2 == 0;
                    let mut route = routing.write().unwrap();
                    let mut update = parameters.prepare_update().unwrap();
                    update.begin();
                    parameters
                        .channel(0)
                        .unwrap()
                        .set_gain_linear(if old { 1.0 } else { 0.25 });
                    std::thread::yield_now();
                    parameters.master().set_muted(!old);
                    route.channel_routes[0].to_master = old;
                    drop(route);
                    drop(update);
                }
            });
            for _ in 0..4_000 {
                engine.refresh_controls();
                let old = engine.active_parameters.channel(0).unwrap().gain_linear() == 1.0;
                assert_eq!(engine.active_routing.channel_routes[0].to_master, old);
                assert_eq!(engine.active_parameters.master().muted(), !old);
            }
            writer.join().unwrap();
        });
        engine.refresh_controls();
        assert_eq!(
            engine.active_parameters.channel(0).unwrap().gain_linear(),
            0.25
        );
    }

    #[test]
    fn control_refresh_reuses_both_preallocated_parameter_and_route_snapshots() {
        let mut engine = engine_with_input(&[0.0; 1]);
        let mut parameter_buffers = [
            engine.active_parameters.channels().as_ptr(),
            engine.parameter_scratch.channels().as_ptr(),
        ];
        parameter_buffers.sort();
        let mut route_buffers = [
            engine.active_routing.channel_routes.as_ptr(),
            engine.routing_scratch.channel_routes.as_ptr(),
        ];
        route_buffers.sort();
        let mut eq_buffers = [
            engine.active_parameters.channels()[0].eq_bands().as_ptr(),
            engine.parameter_scratch.channels()[0].eq_bands().as_ptr(),
        ];
        eq_buffers.sort();
        for _ in 0..1_000 {
            engine.refresh_controls();
            let mut parameters = [
                engine.active_parameters.channels().as_ptr(),
                engine.parameter_scratch.channels().as_ptr(),
            ];
            let mut routes = [
                engine.active_routing.channel_routes.as_ptr(),
                engine.routing_scratch.channel_routes.as_ptr(),
            ];
            let mut eq = [
                engine.active_parameters.channels()[0].eq_bands().as_ptr(),
                engine.parameter_scratch.channels()[0].eq_bands().as_ptr(),
            ];
            parameters.sort();
            routes.sort();
            eq.sort();
            assert_eq!(parameters, parameter_buffers);
            assert_eq!(routes, route_buffers);
            assert_eq!(eq, eq_buffers);
        }
    }

    #[test]
    fn solo_never_changes_program_audio() {
        let input = vec![0.2; 8_192];
        let mut normal = engine_with_input(&input);
        let mut soloed = engine_with_input(&input);
        soloed.parameters.channel(0).unwrap().set_solo(true);

        for _ in 0..2_000 {
            assert_eq!(
                normal.next_output_frame().program,
                soloed.next_output_frame().program
            );
        }
    }

    #[test]
    fn no_solo_monitor_matches_program() {
        let input = vec![0.2; 2_048];
        let mut engine = engine_with_input(&input);
        for _ in 0..1_000 {
            let frame = engine.next_output_frame();
            assert_eq!(frame.program, frame.monitor);
        }
    }

    #[test]
    fn details_measure_inputs_before_patch_and_program_after_playback_gate() {
        let (mut engine, clock) = engine_with_playback(&[-0.4; 4096]);
        let signal = engine.signal_state.clone();
        signal.details.set_view(MeterView::Io);
        clock.set_playing(true);
        render_tail(&mut engine, 1024, 1);
        let Some(MeterDetails::Io {
            inputs,
            program,
            monitor,
        }) = signal.snapshot().details
        else {
            panic!("I/O meters missing");
        };
        assert_eq!(inputs, [0.4]);
        assert_eq!(program, [0.0, 0.0]);
        assert!(monitor.iter().all(|&peak| peak > 0.2));

        engine
            .routing
            .write()
            .unwrap()
            .set_channel_source(0, ChannelSource::Off)
            .unwrap();
        render_tail(&mut engine, 1024, 1);
        let snapshot = signal.snapshot();
        let Some(MeterDetails::Io { inputs, .. }) = snapshot.details else {
            panic!()
        };
        assert_eq!(inputs, [0.4]);
        assert_eq!(snapshot.levels.channels[0].peak, 0.0);
    }

    #[test]
    fn details_meter_wet_returns_without_changing_the_mix() {
        use crate::state::{ChorusSnapshot, DelaySnapshot};

        let input: Vec<f32> = (0..8192).map(|i| (i as f32 * 0.12).sin() * 0.2).collect();
        let mut normal = engine_with_input(&input);
        let mut measured = engine_with_input(&input);
        let signal = measured.signal_state.clone();
        signal.details.set_view(MeterView::Fx);
        for _ in 0..512 {
            assert_eq!(normal.next_output_frame(), measured.next_output_frame());
        }
        // Dry Main LR is already active, but no wet signal exists yet.
        let Some(MeterDetails::Fx {
            reverb,
            delay,
            chorus,
        }) = signal.snapshot().details
        else {
            panic!()
        };
        assert_eq!([reverb, delay, chorus], [[0.0; 2]; 3]);
        for engine in [&normal, &measured] {
            enable_reverb(engine);
            engine.parameters.delay().apply(&DelaySnapshot {
                enabled: true,
                time_ms: 50.0,
                bus_index: 0,
                ..Default::default()
            });
            engine.parameters.chorus().apply(&ChorusSnapshot {
                enabled: true,
                bus_index: 0,
                ..Default::default()
            });
        }
        for _ in 0..7168 {
            assert_eq!(normal.next_output_frame(), measured.next_output_frame());
        }
        let Some(MeterDetails::Fx {
            reverb,
            delay,
            chorus,
        }) = signal.snapshot().details
        else {
            panic!()
        };
        for stereo in [reverb, delay, chorus] {
            assert!(stereo.iter().all(|&peak| peak > 0.0 && peak.is_finite()));
        }
        assert!(normal.signal_state.snapshot().details.is_none());
    }

    #[test]
    fn playback_is_monitor_only_from_its_first_frame() {
        let samples = vec![0.2; 4_096];
        let (mut engine, clock) = engine_with_playback(&samples);
        clock.set_playing(true);
        let mut monitor_peak = 0.0_f32;
        for _ in 0..1_024 {
            let frame = engine.next_output_frame();
            assert_eq!(frame.program, [0.0, 0.0]);
            monitor_peak = monitor_peak.max(frame.monitor[0].abs());
        }
        assert!(monitor_peak > 0.1);
        assert!(engine.signal_state.input_status.snapshot().connected);

        clock.set_playing(false);
        let before = clock.consumed_frames();
        let output = render_tail(&mut engine, 1_024, 128);
        assert_eq!(clock.consumed_frames(), before);
        assert!(peak(output.iter().map(|frame| frame.monitor[0])) < 0.000_1);
        assert!(engine.signal_state.input_status.snapshot().connected);
    }

    #[test]
    fn enabling_playback_program_is_ramped_without_changing_monitor() {
        let samples = vec![0.2; 8_192];
        let (mut engine, clock) = engine_with_playback(&samples);
        let (mut monitor_only, monitor_clock) = engine_with_playback(&samples);
        clock.set_playing(true);
        monitor_clock.set_playing(true);
        for _ in 0..1_024 {
            engine.next_output_frame();
            monitor_only.next_output_frame();
        }

        let mut last = 0.0;
        for enabled in [true, false] {
            clock.set_program_enabled(enabled);
            for _ in 0..512 {
                let output = engine.next_output_frame();
                let reference = monitor_only.next_output_frame();
                assert_eq!(output.monitor, reference.monitor);
                assert_eq!(reference.program, [0.0, 0.0]);
                assert!((output.program[0] - last).abs() < 0.001);
                last = output.program[0];
            }
            if enabled {
                assert!(last > 0.1);
            } else {
                assert_eq!(last, 0.0);
            }
        }
    }

    #[test]
    fn live_to_playback_changes_never_send_monitor_only_audio_to_program() {
        let live = vec![0.2; 8_192];
        let (mut engine, control) = engine_and_sender_with_input(&live);
        let live_tail = render_tail(&mut engine, 1_024, 1);
        assert!(live_tail[0].program[0] > 0.1);

        let (mut sink, source, clock) = playback_tap(
            InputFormat {
                sample_rate: SAMPLE_RATE,
                channels: 1,
            },
            4_096,
        );
        for _ in 0..4_096 {
            assert!(sink.push_frame(&[-0.4]));
        }
        clock.set_playing(true);
        control.send(InputSwap::Set { swap_id: 2, source }).unwrap();
        let mut last_monitor = 0.0;
        for _ in 0..1_024 {
            let frame = engine.next_output_frame();
            if clock.consumed_frames() > 0 {
                assert_eq!(frame.program, [0.0, 0.0]);
            }
            last_monitor = frame.monitor[0];
        }
        assert!(clock.consumed_frames() > 0);
        assert!(last_monitor < -0.2);
    }

    #[test]
    fn loading_paused_playback_fades_live_audio_out_and_retains_the_first_frame() {
        let (mut engine, control) = engine_and_sender_with_input(&vec![0.2; 8_192]);
        render_tail(&mut engine, 1_024, 1);
        let (mut sink, source, clock) = playback_tap(
            InputFormat {
                sample_rate: SAMPLE_RATE,
                channels: 1,
            },
            4_096,
        );
        for _ in 0..4_096 {
            assert!(sink.push_frame(&[-0.4]));
        }
        control.send(InputSwap::Set { swap_id: 2, source }).unwrap();
        let output = render_tail(&mut engine, 1_024, 128);
        assert_eq!(clock.consumed_frames(), 0);
        assert_eq!(clock.underflow_frames(), 0);
        assert!(output.iter().all(|frame| frame.program == [0.0, 0.0]));
        assert!(peak(output.iter().map(|frame| frame.monitor[0])) < 0.000_1);
        assert!(engine.signal_state.input_status.snapshot().connected);

        clock.set_playing(true);
        let output = render_tail(&mut engine, 1_024, 128);
        assert_eq!(clock.consumed_frames(), 1_024);
        assert!(output.iter().all(|frame| frame.program == [0.0, 0.0]));
        assert!(output.last().unwrap().monitor[0] < -0.2);
    }

    #[test]
    fn returning_live_never_broadcasts_private_playback_reverb() {
        for transport in ["playing", "paused", "eof"] {
            for clear in [false, true] {
                let length = if transport == "eof" { 4_096 } else { 8_192 };
                let samples: Vec<_> = (0..length)
                    .map(|frame| (frame as f32 * 0.03).sin() * 0.3)
                    .collect();
                let (mut engine, control, clock) = engine_and_sender_with_playback(&samples);
                enable_reverb(&engine);
                if transport == "eof" {
                    clock.finish();
                }
                clock.set_playing(true);
                let heard = render_tail(&mut engine, 4_096, 256);
                assert!(peak(heard.iter().map(|frame| frame.monitor[0])) > 0.005);
                assert!(heard.iter().all(|frame| frame.program == [0.0, 0.0]));
                if transport != "playing" {
                    clock.set_playing(false);
                }

                if clear {
                    control.send(InputSwap::Clear { swap_id: 2 }).unwrap();
                } else {
                    queue_input(&control, 2, &[0.0; 8_192]);
                }
                // Both mixes keep their reverb enabled. Only a source boundary
                // can distinguish the private tail from legitimate live reverb.
                let output = render_tail(&mut engine, 4_096, 4_096);
                let leak = peak(output.iter().flat_map(|frame| frame.program));
                assert_eq!(leak, 0.0, "private tail leaked: {transport}, clear={clear}");
                assert!(engine.parameters.reverb().enabled());

                engine
                    .routing
                    .write()
                    .unwrap()
                    .set_route_to_master(0, true)
                    .unwrap();
                queue_input(&control, 3, &[0.2; 4_096]);
                let live = render_tail(&mut engine, 1_024, 128);
                assert!(peak(live.iter().map(|frame| frame.program[0])) > 0.1);
            }
        }
    }

    #[test]
    fn returning_live_flushes_private_eq_history_and_limiter_delay() {
        for bus_eq in [false, true] {
            let samples: Vec<_> = (0..8_192)
                .map(|frame| (frame as f32 * 0.003).sin() * 0.2)
                .collect();
            let (mut engine, control, clock) = engine_and_sender_with_playback(&samples);
            let parameters = engine.parameters.clone();
            let band = if bus_eq {
                let mut routing = engine.routing.write().unwrap();
                routing.set_route_to_master(0, false).unwrap();
                routing.set_send_enabled(0, BusId(0), true).unwrap();
                parameters.bus(0).unwrap().eq_band(0).unwrap()
            } else {
                parameters.channel(0).unwrap().eq_band(0).unwrap()
            };
            band.set_band_type(EqBandType::LowPass);
            band.set_frequency_hz(20.0);
            band.set_q(10.0);
            band.set_enabled(true);
            clock.set_playing(true);
            render_tail(&mut engine, 4_096, 1);
            clock.set_playing(false);
            let tail = render_tail(&mut engine, 64, 64);
            assert!(peak(tail.iter().map(|frame| frame.monitor[0])) > 0.001);
            queue_input(&control, 2, &[0.0; 8_192]);
            let output = render_tail(&mut engine, 2_048, 2_048);
            assert!(output.iter().all(|frame| frame.program == [0.0, 0.0]));
        }
    }

    #[test]
    fn ordinary_live_input_recovery_keeps_its_reverb_tail() {
        let samples: Vec<_> = (0..8_192)
            .map(|frame| (frame as f32 * 0.03).sin() * 0.3)
            .collect();
        let (mut engine, control) = engine_and_sender_with_input(&samples);
        enable_reverb(&engine);
        render_tail(&mut engine, 4_096, 1);
        control.send(InputSwap::Clear { swap_id: 2 }).unwrap();
        let tail = render_tail(&mut engine, 2_048, 256);
        assert!(peak(tail.iter().map(|frame| frame.program[0])) > 0.001);
        queue_input(&control, 3, &[0.0; 4_096]);
        let recovered = render_tail(&mut engine, 1_024, 256);
        assert!(peak(recovered.iter().map(|frame| frame.program[0])) > 0.001);
    }

    #[test]
    fn pending_monitor_only_playback_blocks_live_audio_before_remix_settings_apply() {
        let (mut engine, control) = engine_and_sender_with_input(&[0.2; 8_192]);
        assert!(render_tail(&mut engine, 1_024, 1)[0].program[0] > 0.1);
        // Fill the handoff queue so the newest monitor-only source still lives
        // on the control thread. Its safety intent must not wait for admission.
        for swap_id in 2..=5 {
            queue_input(&control, swap_id, &[0.2; 1_024]);
        }
        let (_, source, _clock) = playback_tap(
            InputFormat {
                sample_rate: SAMPLE_RATE,
                channels: 1,
            },
            1_024,
        );
        control.send(InputSwap::Set { swap_id: 6, source }).unwrap();
        engine
            .parameters
            .channel(0)
            .unwrap()
            .set_input_gain_linear(4.0);
        let output = render_tail(&mut engine, BLOCK_SIZE, BLOCK_SIZE);
        assert_eq!(engine.input.as_ref().unwrap().swap_id, 1);
        assert!(output.iter().all(|frame| frame.program == [0.0, 0.0]));
    }

    #[test]
    fn a_retirement_backlog_cannot_reopen_program_before_monitor_only_admission() {
        let samples: Vec<_> = (0..8_192)
            .map(|frame| (frame as f32 * 0.03).sin() * 0.3)
            .collect();
        let (mut engine, control) = engine_and_sender_with_input(&samples);
        enable_reverb(&engine);
        let live = render_tail(&mut engine, 4_096, 128);
        assert!(peak(live.iter().map(|frame| frame.program[0])) > 0.005);

        queue_input(&control, 2, &samples);
        render_tail(&mut engine, BLOCK_SIZE, 1);
        assert_eq!(engine.pending_input.as_ref().unwrap().swap_id, 2);
        // Three obsolete updates and the replaced pending input occupy all
        // four retirement slots before the old live source finishes its fade.
        for swap_id in 3..=5 {
            queue_input(&control, swap_id, &samples);
        }
        let (_, source, _clock) = playback_tap(
            InputFormat {
                sample_rate: SAMPLE_RATE,
                channels: 1,
            },
            1_024,
        );
        control.send(InputSwap::Set { swap_id: 6, source }).unwrap();
        engine.parameters.reverb().apply(&ReverbSnapshot {
            return_gain_db: 6.0,
            ..engine.parameters.reverb().snapshot()
        });
        let fading = render_tail(&mut engine, BLOCK_SIZE * 3, BLOCK_SIZE * 3);
        assert!(fading.iter().all(|frame| frame.program == [0.0, 0.0]));
        assert!(engine.input.is_none());
        assert!(engine.retired_input.is_some());
        assert_eq!(engine.pending_input.as_ref().unwrap().swap_id, 6);

        let waiting = render_tail(&mut engine, 1_024, 1_024);
        assert!(peak(waiting.iter().map(|frame| frame.monitor[0])) > 0.005);
        let leak = peak(waiting.iter().flat_map(|frame| frame.program));
        assert_eq!(leak, 0.0, "pending monitor-only source reopened program");
        control.maintain();
        let admitted = render_tail(&mut engine, 1_024, 1_024);
        assert!(engine.input.as_ref().unwrap().source.is_playback());
        assert!(admitted.iter().all(|frame| frame.program == [0.0, 0.0]));
    }

    #[test]
    fn an_explicitly_armed_playback_seek_does_not_close_the_program_gate() {
        let (mut engine, control, clock) = engine_and_sender_with_playback(&[0.2; 4_096]);
        clock.set_program_enabled(true);
        clock.set_playing(true);
        render_tail(&mut engine, 1_024, 1);
        let (mut sink, source, clock) = playback_tap(
            InputFormat {
                sample_rate: SAMPLE_RATE,
                channels: 1,
            },
            1_024,
        );
        for _ in 0..1_024 {
            assert!(sink.push_frame(&[0.2]));
        }
        clock.set_program_enabled(true);
        clock.set_playing(true);
        control.send(InputSwap::Set { swap_id: 2, source }).unwrap();
        let output = render_tail(&mut engine, BLOCK_SIZE, BLOCK_SIZE);
        assert!(output.iter().all(|frame| frame.program[0] > 0.01));
    }

    #[test]
    fn pfl_is_before_mute_and_fader() {
        let input = vec![0.2; 8_192];
        let mut engine = engine_with_input(&input);
        let channel = engine.parameters.channel(0).unwrap();
        channel.set_gain_linear(0.0);
        channel.set_muted(true);
        channel.set_solo(true);
        engine.parameters.monitor().set_solo_mode(SoloMode::Pfl);

        let tail = render_tail(&mut engine, 1_500, 128);
        let program_peak = peak(tail.iter().map(|frame| frame.program[0]));
        let monitor_peak = peak(tail.iter().map(|frame| frame.monitor[0]));
        assert!(program_peak < 0.000_1);
        assert!(monitor_peak > 0.05);
    }

    #[test]
    fn afl_is_after_mute_fader_and_pan() {
        let input = vec![0.2; 8_192];
        let mut engine = engine_with_input(&input);
        let channel = engine.parameters.channel(0).unwrap();
        channel.set_gain_linear(0.0);
        channel.set_muted(true);
        channel.set_solo(true);
        engine.parameters.monitor().set_solo_mode(SoloMode::Afl);

        let tail = render_tail(&mut engine, 1_500, 128);
        let monitor_peak = peak(tail.iter().map(|frame| frame.monitor[0]));
        assert!(monitor_peak < 0.000_1);
    }

    #[test]
    fn fader_change_is_ramped() {
        let input = vec![0.2; 8_192];
        let mut engine = engine_with_input(&input);
        for _ in 0..800 {
            engine.next_output_frame();
        }
        engine.parameters.channel(0).unwrap().set_gain_linear(0.0);

        let values: Vec<f32> = (0..600)
            .map(|_| engine.next_output_frame().program[0])
            .collect();
        let maximum_step = values
            .windows(2)
            .map(|pair| (pair[1] - pair[0]).abs())
            .fold(0.0_f32, f32::max);
        assert!(maximum_step < 0.005, "maximum step was {maximum_step}");
    }

    #[test]
    fn channel_and_bus_polarity_changes_are_ramped() {
        for bus_path in [false, true] {
            let input = vec![0.2; 8_192];
            let mut engine = engine_with_input(&input);
            if bus_path {
                let mut routing = engine.routing.write().unwrap();
                routing.set_route_to_master(0, false).unwrap();
                routing.set_send_enabled(0, BusId(0), true).unwrap();
            }
            let original = render_tail(&mut engine, 1_024, 1)[0].program[0];
            assert!(original > 0.1);
            if bus_path {
                engine
                    .parameters
                    .bus(0)
                    .unwrap()
                    .set_polarity_inverted(true);
            } else {
                engine
                    .parameters
                    .channel(0)
                    .unwrap()
                    .set_polarity_inverted(true);
            }
            let inverted = assert_ramped_transition(&mut engine, original);
            assert!((inverted + original).abs() < 0.000_01);
            if bus_path {
                engine
                    .parameters
                    .bus(0)
                    .unwrap()
                    .set_polarity_inverted(false);
            } else {
                engine
                    .parameters
                    .channel(0)
                    .unwrap()
                    .set_polarity_inverted(false);
            }
            let restored = assert_ramped_transition(&mut engine, inverted);
            assert!((restored - original).abs() < 0.000_01);
        }
    }

    #[test]
    fn rapid_polarity_changes_remain_finite_and_continuous() {
        for bus_path in [false, true] {
            let input = vec![0.2; 16_384];
            let mut engine = engine_with_input(&input);
            if bus_path {
                let mut routing = engine.routing.write().unwrap();
                routing.set_route_to_master(0, false).unwrap();
                routing.set_send_enabled(0, BusId(0), true).unwrap();
            }
            let original = render_tail(&mut engine, 1_024, 1)[0].program[0];
            let mut previous = original;
            for toggle in 0..100 {
                if bus_path {
                    engine
                        .parameters
                        .bus(0)
                        .unwrap()
                        .set_polarity_inverted(toggle % 2 == 0);
                } else {
                    engine
                        .parameters
                        .channel(0)
                        .unwrap()
                        .set_polarity_inverted(toggle % 2 == 0);
                }
                for _ in 0..BLOCK_SIZE {
                    let sample = engine.next_output_frame().program[0];
                    assert!(sample.is_finite());
                    assert!((sample - previous).abs() < 0.001);
                    previous = sample;
                }
            }
            let restored = assert_ramped_transition(&mut engine, previous);
            assert!((restored - original).abs() < 0.000_01);
        }
    }

    #[test]
    fn send_level_and_enable_changes_are_ramped() {
        let input = vec![0.2; 16_384];
        let mut engine = engine_with_input(&input);
        let routing = engine.routing.clone();
        {
            let mut plan = routing.write().unwrap();
            plan.set_route_to_master(0, false).unwrap();
            plan.set_send_enabled(0, BusId(0), true).unwrap();
        }
        let settled = render_tail(&mut engine, 1_024, 1)[0].program[0];
        assert!(settled > 0.1);

        routing
            .write()
            .unwrap()
            .set_send_level(0, BusId(0), 0.25)
            .unwrap();
        let quieter = assert_ramped_transition(&mut engine, settled);
        assert!((quieter - settled * 0.25).abs() < 0.000_1);

        routing
            .write()
            .unwrap()
            .set_send_enabled(0, BusId(0), false)
            .unwrap();
        let silent = assert_ramped_transition(&mut engine, quieter);
        assert!(silent.abs() < 0.000_1);

        routing
            .write()
            .unwrap()
            .set_send_enabled(0, BusId(0), true)
            .unwrap();
        let restored = assert_ramped_transition(&mut engine, silent);
        assert!((restored - quieter).abs() < 0.000_1);
    }

    #[test]
    fn send_tap_changes_are_ramped_and_reach_the_correct_stage() {
        let input = vec![0.2; 16_384];
        let mut engine = engine_with_input(&input);
        let routing = engine.routing.clone();
        engine.parameters.channel(0).unwrap().set_gain_linear(0.25);
        {
            let mut plan = routing.write().unwrap();
            plan.set_route_to_master(0, false).unwrap();
            plan.set_send_enabled(0, BusId(0), true).unwrap();
        }
        let post_fader = render_tail(&mut engine, 1_024, 1)[0].program[0];
        assert!(post_fader > 0.01);

        routing
            .write()
            .unwrap()
            .set_send_tap_point(0, BusId(0), SendTapPoint::PreFader)
            .unwrap();
        let pre_fader = assert_ramped_transition(&mut engine, post_fader);
        assert!((pre_fader - post_fader * 4.0).abs() < 0.000_1);

        routing
            .write()
            .unwrap()
            .set_send_tap_point(0, BusId(0), SendTapPoint::PostFader)
            .unwrap();
        let restored = assert_ramped_transition(&mut engine, pre_fader);
        assert!((restored - post_fader).abs() < 0.000_1);
    }

    #[test]
    fn solo_never_changes_send_audio() {
        let input = vec![0.2; 8_192];
        let mut normal = engine_with_input(&input);
        let mut soloed = engine_with_input(&input);
        for engine in [&mut normal, &mut soloed] {
            let mut routing = engine.routing.write().unwrap();
            routing.set_route_to_master(0, false).unwrap();
            routing.set_send_enabled(0, BusId(0), true).unwrap();
        }
        soloed.parameters.channel(0).unwrap().set_solo(true);
        soloed.parameters.bus(0).unwrap().set_solo(true);
        for _ in 0..2_000 {
            assert_eq!(
                normal.next_output_frame().program,
                soloed.next_output_frame().program
            );
        }
    }

    #[test]
    fn monitor_gain_and_mute_never_change_program() {
        let input = vec![0.2; 8_192];
        let mut normal = engine_with_input(&input);
        let mut monitor_muted = engine_with_input(&input);
        monitor_muted.parameters.monitor().set_gain_linear(0.25);
        monitor_muted.parameters.monitor().set_muted(true);

        let mut last_monitor = [1.0, 1.0];
        for _ in 0..2_000 {
            let normal_frame = normal.next_output_frame();
            let muted_frame = monitor_muted.next_output_frame();
            assert_eq!(normal_frame.program, muted_frame.program);
            last_monitor = muted_frame.monitor;
        }
        assert!(last_monitor[0].abs() < 0.000_1);
        assert!(last_monitor[1].abs() < 0.000_1);
    }

    #[test]
    fn dsp_routing_follows_control_updates() {
        let input = vec![0.2; 16_384];
        let mut engine = engine_with_input(&input);
        let routing = engine.routing.clone();

        let audible = render_tail(&mut engine, 1_000, 128);
        assert!(peak(audible.iter().map(|frame| frame.program[0])) > 0.05);

        {
            let mut plan = routing.write().expect("routing write lock");
            plan.set_route_to_master(0, false).unwrap();
        }
        let muted = render_tail(&mut engine, 1_000, 128);
        assert!(peak(muted.iter().map(|frame| frame.program[0])) < 0.000_1);

        {
            let mut plan = routing.write().expect("routing write lock");
            plan.set_route_to_master(0, true).unwrap();
        }
        let restored = render_tail(&mut engine, 1_000, 128);
        assert!(peak(restored.iter().map(|frame| frame.program[0])) > 0.05);
    }

    #[test]
    fn callback_does_not_read_the_metadata_lock() {
        let input = vec![0.2; 4_096];
        let mut engine = engine_with_input(&input);
        let routing = engine.routing.clone();

        let panic_result = catch_unwind(AssertUnwindSafe(|| {
            let mut plan = routing.write().expect("routing write lock");
            plan.set_channel_source(0, ChannelSource::Off).unwrap();
            panic!("poison routing metadata for the test");
        }));
        assert!(panic_result.is_err());
        assert!(routing.read().is_err());

        let output = render_tail(&mut engine, 500, 128);
        assert!(peak(output.iter().map(|frame| frame.program[0])) < 0.000_1);
    }

    #[test]
    fn input_clear_fades_without_resetting_processing() {
        let input = vec![1.0; 16_384];
        let (mut engine, sender) = engine_and_sender_with_input(&input);
        let parameters = engine.parameters.clone();
        let channel = parameters.channel(0).unwrap();
        let eq = channel.eq_band(1).unwrap();
        eq.set_enabled(true);
        eq.set_gain_db(6.0);
        eq.set_frequency_hz(1_000.0);

        let compressor = channel.compressor();
        compressor.set_enabled(true);
        compressor.set_threshold_db(-24.0);
        compressor.set_ratio(6.0);
        compressor.set_attack_ms(0.1);
        compressor.set_release_ms(1_000.0);
        compressor.set_makeup_db(12.0);
        compressor.set_sidechain_hpf_hz(0.0);

        let expander = channel.expander();
        expander.set_enabled(true);
        expander.set_threshold_db(-60.0);
        expander.set_ratio(2.0);
        expander.set_release_ms(1_000.0);
        parameters.master().set_limiter_threshold_db(-12.0);

        let mut last = 0.0;
        for _ in 0..(BLOCK_SIZE * 32) {
            last = engine.next_output_frame().program[0];
        }
        assert!(last.abs() > 0.05);
        assert!(engine.signal_state.limiter.snapshot().master_reduction_db < -0.1);

        sender
            .send(InputSwap::Clear { swap_id: 2 })
            .expect("clear input");
        let mut output = Vec::with_capacity(BLOCK_SIZE * 8 + 1);
        output.push(last);
        for _ in 0..(BLOCK_SIZE * 8) {
            output.push(engine.next_output_frame().program[0]);
        }

        let maximum_step = output
            .windows(2)
            .map(|pair| (pair[1] - pair[0]).abs())
            .fold(0.0_f32, f32::max);
        assert!(maximum_step < 0.02, "maximum step was {maximum_step}");
        assert!(output.last().copied().unwrap_or_default().abs() < 0.000_1);
        assert!(engine.input.is_none());

        assert!(eq.enabled());
        assert_eq!(eq.gain_db(), 6.0);
        assert_eq!(eq.frequency_hz(), 1_000.0);
        assert!(compressor.enabled());
        assert_eq!(compressor.threshold_db(), -24.0);
        assert_eq!(compressor.ratio(), 6.0);
        assert_eq!(compressor.release_ms(), 1_000.0);
        assert_eq!(compressor.makeup_db(), 12.0);
        assert!(expander.enabled());
        assert_eq!(expander.threshold_db(), -60.0);
        assert_eq!(expander.release_ms(), 1_000.0);
        assert_eq!(parameters.master().limiter_threshold_db(), -12.0);

        let signal = engine.signal_state.snapshot();
        assert!(!signal.input.connected);
        assert_eq!(signal.input.channels, 0);
        assert_eq!(signal.levels.channels[0].peak, 0.0);
        assert_eq!(signal.levels.post_fader_channels[0].peak, 0.0);
        assert_eq!(signal.compressor.channels[0], 0.0);
        assert_eq!(signal.expander.channels[0], 0.0);
    }

    #[test]
    fn clearing_channel_input_clears_rta_without_changing_target() {
        let input: Vec<f32> = (0..16_384)
            .map(|index| {
                let phase = index as f32 * 1_000.0 * std::f32::consts::TAU / SAMPLE_RATE as f32;
                phase.sin() * 0.25
            })
            .collect();
        let (mut engine, sender) = engine_and_sender_with_input(&input);
        engine
            .signal_state
            .rta
            .set_target(RtaTargetKind::Channel, 0);

        for _ in 0..(BLOCK_SIZE * 32) {
            engine.next_output_frame();
        }
        let before = engine.signal_state.rta.snapshot();
        assert!(before.bins.iter().any(|value| *value > -70.0));

        sender
            .send(InputSwap::Clear { swap_id: 2 })
            .expect("clear input");
        engine.next_output_frame();

        let after = engine.signal_state.rta.snapshot();
        assert_eq!(after.target.kind, RtaTargetKind::Channel);
        assert_eq!(after.target.index, 0);
        assert!(after.bins.iter().all(|value| *value == -80.0));
    }

    #[test]
    fn replaced_inputs_are_retired_without_being_freed_during_render() {
        let samples = vec![0.2; 8_192];
        let (mut engine, control) = engine_and_sender_with_input(&samples);
        render_tail(&mut engine, 1_024, 1);
        queue_input(&control, 2, &samples);

        let output = render_tail(&mut engine, 1_024, 128);
        assert!(peak(output.iter().map(|frame| frame.program[0])) > 0.1);
        assert_eq!(control.dropped_input_count(), 0);
        control.maintain();
        assert_eq!(control.dropped_input_count(), 1);

        control.send(InputSwap::Clear { swap_id: 3 }).unwrap();
        let output = render_tail(&mut engine, 1_024, 128);
        assert!(peak(output.iter().map(|frame| frame.program[0])) < 0.000_1);
        assert_eq!(control.dropped_input_count(), 1);
        control.maintain();
        assert_eq!(control.dropped_input_count(), 2);
    }

    #[test]
    fn a_full_retirement_queue_keeps_inputs_until_control_can_free_them() {
        let samples = vec![0.2; 8_192];
        let (mut engine, control) = engine_and_sender_with_input(&samples);
        render_tail(&mut engine, 1_024, 1);

        // Simulate device changes while the program output was stopped. Four
        // changes queue, and the remaining control-side slot keeps only #10.
        for swap_id in 2..=10 {
            queue_input(&control, swap_id, &samples);
        }
        let dropped_on_control = control.dropped_input_count();
        assert_eq!(dropped_on_control, 4);
        let output = render_tail(&mut engine, 1_024, 128);
        assert_eq!(control.dropped_input_count(), dropped_on_control);
        assert!(peak(output.iter().map(|frame| frame.program[0])) < 0.000_1);
        assert!(engine.retired_input.is_some());

        control.maintain();
        assert_eq!(control.dropped_input_count(), dropped_on_control + 4);
        let output = render_tail(&mut engine, 1_024, 128);
        assert_eq!(engine.input_swap_id, 10);
        assert!(peak(output.iter().map(|frame| frame.program[0])) > 0.1);
        assert_eq!(control.dropped_input_count(), dropped_on_control + 4);
        control.maintain();
        assert_eq!(control.dropped_input_count(), 9);
    }

    #[test]
    fn a_new_clear_cannot_reactivate_a_pending_older_input() {
        let samples = vec![0.2; 8_192];
        let (mut engine, control) = engine_and_sender_with_input(&samples);
        render_tail(&mut engine, 1_024, 1);
        queue_input(&control, 2, &samples);
        for _ in 0..BLOCK_SIZE {
            engine.next_output_frame();
        }
        assert!(engine.pending_input.is_some());
        control.send(InputSwap::Clear { swap_id: 3 }).unwrap();
        let output = render_tail(&mut engine, 1_024, 128);
        assert!(engine.input.is_none());
        assert!(engine.pending_input.is_none());
        assert!(peak(output.iter().map(|frame| frame.program[0])) < 0.000_1);
        assert_eq!(control.dropped_input_count(), 0);
        control.maintain();
        assert_eq!(control.dropped_input_count(), 2);
    }

    fn engine_with_input(samples: &[f32]) -> Engine {
        engine_and_sender_with_input(samples).0
    }

    fn engine_with_playback(samples: &[f32]) -> (Engine, Arc<PlaybackClock>) {
        let (engine, _, clock) = engine_and_sender_with_playback(samples);
        (engine, clock)
    }

    fn engine_and_sender_with_playback(
        samples: &[f32],
    ) -> (Engine, InputController, Arc<PlaybackClock>) {
        let configuration = EngineConfiguration {
            sample_rate: SAMPLE_RATE,
            block_size: BLOCK_SIZE,
            channel_count: 1,
            bus_count: 1,
        };
        let (control, receiver) = input_swap_channel(configuration);
        let (mut sink, source, clock) = playback_tap(
            InputFormat {
                sample_rate: SAMPLE_RATE,
                channels: 1,
            },
            samples.len(),
        );
        for sample in samples {
            assert!(sink.push_frame(&[*sample]));
        }
        control.send(InputSwap::Set { swap_id: 1, source }).unwrap();
        (Engine::new(configuration, receiver), control, clock)
    }

    fn enable_reverb(engine: &Engine) {
        engine.parameters.reverb().apply(&ReverbSnapshot {
            enabled: true,
            bus_index: 0,
            decay_seconds: 8.0,
            return_gain_db: 0.0,
            ..Default::default()
        });
        let mut routing = engine.routing.write().unwrap();
        routing.set_route_to_master(0, false).unwrap();
        routing.set_send_enabled(0, BusId(0), true).unwrap();
        routing.set_bus_to_master(BusId(0), false).unwrap();
    }

    fn engine_and_sender_with_input(samples: &[f32]) -> (Engine, InputController) {
        let configuration = EngineConfiguration {
            sample_rate: SAMPLE_RATE,
            block_size: BLOCK_SIZE,
            channel_count: 1,
            bus_count: 1,
        };
        let (sender, receiver) = input_swap_channel(configuration);
        let engine = Engine::new(configuration, receiver);
        queue_input(&sender, 1, samples);
        (engine, sender)
    }

    fn queue_input(sender: &InputController, swap_id: u64, samples: &[f32]) {
        let format = InputFormat {
            sample_rate: SAMPLE_RATE,
            channels: 1,
        };
        let (mut sink, source) = input_tap(format, samples.len());
        for sample in samples {
            assert!(sink.push_frame(&[*sample]));
        }
        sender.send(InputSwap::Set { swap_id, source }).unwrap();
    }

    fn render_tail(engine: &mut Engine, frames: usize, tail: usize) -> Vec<OutputFrame> {
        let mut output = Vec::with_capacity(tail);
        for index in 0..frames {
            let frame = engine.next_output_frame();
            if index + tail >= frames {
                output.push(frame);
            }
        }
        output
    }

    fn peak(values: impl Iterator<Item = f32>) -> f32 {
        values.map(f32::abs).fold(0.0, f32::max)
    }

    fn assert_ramped_transition(engine: &mut Engine, previous: f32) -> f32 {
        let mut last = previous;
        let mut maximum_step = 0.0_f32;
        for _ in 0..768 {
            let sample = engine.next_output_frame().program[0];
            maximum_step = maximum_step.max((sample - last).abs());
            last = sample;
        }
        assert!(maximum_step < 0.001, "maximum step was {maximum_step}");
        last
    }
}
