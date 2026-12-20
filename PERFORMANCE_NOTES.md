# Performance Notes

## Meters page fader sweep (Dec 17, 2026)

Each of the three rows now draws changed columns on one canvas. Signal snapshots
schedule at most one repaint per row per frame. Moving a fader does not rebuild
the scales or redraw the meter grid on its own. Hover to inspect a channel or
focus a row and use the arrow keys, Home and End.

In a 1920×1080 WebKit test on the development Mac, the first fader moved down
40.5 dB and back to unity in 96 pointer steps. Both builds delivered all 96
changes to a simulated Tauri receiver with React Scan enabled. Times below are
the 95th percentile gap between successive gain commands in one paired run.

| Active channels | Previous build | New build |
| --- | ---: | ---: |
| 1 | 87 ms | 35 ms |
| 32 | 129 ms | 33 ms |

These are UI timings. They exclude the Rust mixer, audio hardware and USB
transport. Repeat the sweep during the iMac rehearsal and listen for dropouts
while watching the input counters.

To run the optional test from the project root, install Playwright separately.
The script serves the production frontend on loopback, simulates moving input,
gate and compressor levels, and checks keyboard inspection after resizing.
Timing varies with load, so the assertions check behavior and report timing.

```sh
npm run build
npm install --prefix .checkpoints/meter-test playwright@1.56.1
.checkpoints/meter-test/node_modules/.bin/playwright install webkit
NODE_PATH="$PWD/.checkpoints/meter-test/node_modules" node scripts/bench-meters.cjs
```

## Console interaction checks

After the build and WebKit setup above, run the console checks with the same
simulated 32-channel input.

```sh
NODE_PATH="$PWD/.checkpoints/meter-test/node_modules" node scripts/check-console.cjs
```

At 1200 × 760 and 1920 × 1080 the test selects and drags EQ handles, checks
numeric entry and cancellation, watches the analyzer update, toggles gate
and compressor processing, adjusts thresholds and checks the quick actions.
It also verifies bus edits use the bus commands. The test never connects to
an audio device.

The EQ spectrum uses the existing signal snapshots. It repaints a canvas
and leaves the response curve alone between edits. Home and EQ share the
same frequency mapping and filter math. Run `npm test` for the response
checks, including shelf slopes and gain at the center frequency.

## Completion pass (Nov 1, 2026)

- Shared sampler subscriptions now have idempotent removal, correct restart
  behavior, visibility handling, and HMR cleanup. Peak-hold/sample consumers use
  that shared lifecycle. Regression tests cover unsubscribe/remount behavior.
- Recorder/playback status each have one persistent polling observer at 500 ms;
  export polls only while active. Console pages share those caches rather than
  adding polling loops. Background-window polling pauses. Status indicators are
  leaf components and do not subscribe the entire mixer layout to progress.
- Raw recording uses a preallocated 65,536-frame × 64-channel queue (16 MiB).
  Input callbacks only push complete frames; deinterleaving, WAV writes, fsync,
  and metadata checkpoints happen on a disk worker. A stalled disk stops the
  recording rather than growing the queue or blocking the program mix.
- Playback uses bounded read-ahead, not a whole-file decode. Export uses a
  separate engine and fixed blocks; its memory does not grow with song length.
  Both preserve source files. Large libraries still require disk scanning, but
  that scan does not hold the recorder's Start/Stop lock.
- Input-source handoff uses bounded preallocated queues and prepares resamplers
  off the callback. Retired source buffers are freed by the input manager, not
  by the audio callback. Scene recall copies into preallocated block snapshots;
  the callback keeps the prior complete snapshot if a publisher is busy.
- Send and processing-switch fades use preallocated state. EQ type fades use a
  second inline biquad only during the transition; reverb delay storage is fixed.
- Resampling now uses precomputed, phase-interpolated windowed-sinc kernels.
  Intended 44.1/48/96 kHz cases test flatness within 0.1 dB through 20 kHz and
  at least 65 dB alias rejection over the supported ±0.5% clock correction.
  Lookahead is approximately 1.2–1.3 ms. Equal-rate file playback bypasses it.
- A local ARM64 release microbenchmark measured approximately 2.8% of one core
  for 32-channel 48 kHz conversion, 5.3% for 32-channel 96→48 kHz, and 0.6% for
  stereo 48→44.1 kHz. This excludes the rest of the app and is **not** an Intel
  iMac result. Repeat there with realistic processing and recording enabled.

```bash
cd src-tauri
cargo test --release --offline -p mxyzptlk_audio_engine measure_resampler_cpu -- --ignored --nocapture
```

No long-run WebView heap profile or target-hardware soak has been completed for
this pass. These changes remove known lifetime/buffering hazards; they do not
establish that the reported UI-only crash is fixed. Keep React Scan enabled,
record WebView and Rust-process memory separately, and use the release gates in
`PRODUCTION_CHECKLIST.md` before deployment.

## Earlier meter work (Aug 10, 2026)

This document captures current performance risks, the change made today, and
ideas to revisit later as the app grows.

## Current update pipeline (meters)
- Rust exposes a pull snapshot; it no longer emits `engine://signal` forever.
- `useEngineSync` allows only one snapshot request in flight, waits 50ms after
  it settles, and pauses completely while the document is hidden.
- RTA analysis is targeted only while its visible EQ surface owns the target;
  unmounting or hiding that surface clears the target.
- Meter subscriptions remain in leaf components so a meter tick does not
  re-render the full application layout.
- This deliberately prioritizes bounded work and renderer stability over a
  nominally exact visual frame rate. It does not change real-time audio cadence.

## Changes made to reduce global re-renders
- Replaced unbounded push events with backpressured pull snapshots.
- Removed the process-lifetime 30 Hz Tauri emitter and its repeated
  serialization when the WebView is absent or busy.
- Replaced per-LED HeroUI components with lightweight styled elements while
  preserving the meter appearance.
- Moved the master meter subscription out of `App` and into a small
  `LiveMasterMeter` component inside the control panel.
  This keeps meter updates from re-rendering the whole app or the whole control
  panel.
- Moved channel meter subscriptions into a `LiveChannelMeter` component so the
  full channel strip doesn’t re-render at meter cadence.
- Added equality checks on meter selectors so silent channels don’t re-render.
- Narrowed `App`’s engine selector to a boolean (`engineReady`) and narrowed
  fader-bank logic to only read channel counts so global layout doesn’t
  re-render on every parameter change.
- Memoized `MeterLedStack` so LED rows don’t re-render unless the visible LED
  state changes.
- Switched `useSampledValue` to a shared interval sampler (one timer per
  interval) to avoid dozens of tooltip timers.
- Quantized LED calculations (master + compact meters) to reduce jittery
  updates while keeping tooltip dB values accurate.
- Files:
  - `src/App.tsx`
  - `src/features/control-panel/components/control-panel.tsx`
  - `src/features/mixer/components/channel/channel-strip.tsx`

## Likely performance hotspots (current codebase)
1) **Meter snapshot fan-out**
   - Every `setSignal` replaces the whole signal snapshot object.
   - Any selector reading `store.signal` returns new object references each tick
     (even if values are identical), which triggers re-renders for those
     subscribers.
   - Mitigation in place for meters: selector equality checks now skip updates
     when peak/rms values are unchanged.

2) **Shared timer subscribers**
   - `useSampledValue` uses one shared sampler per interval rather than one
     interval per component. Keep new sampled UI on that shared path.

3) **Dense tooltip usage**
   - Tooltips are useful but can add layout/paint work when applied to large
     numbers of meters.

4) **Large re-render trees**
  - Any top-level component that reads `store.signal` causes high-frequency
    re-rendering of everything below it (mitigated for master meter).

5) **Channel meter fan-out**
   - Channel meters are expected to update every tick, but the cost scales with
     channel count, especially if many meters are shown at once.

6) **Polling**
  - `useAudioDeviceWatcher` polls every 2 seconds; not a big hit, but keep in
    mind if more polling is added.

7) **Render instrumentation overhead**
   - React StrictMode intentionally double-invokes renders in dev. Tools like
     React Scan will show more re-renders than an uninstrumented build.
   - React Scan is intentionally enabled in release builds by owner request, so
     production soak tests must leave it enabled and include its real overhead.

8) **Battery / power draw**
   - On a laptop, this app will consume more power than a typical desktop app.
   - The main contributors are:
     - continuous audio input/output streams
     - ongoing resampling
     - real-time DSP
     - meter/RTA repainting
     - glow/shadow-heavy UI on frequently updating elements
   - For the current deployment target (`iMac`), this is not an operational
     blocker, but it is still worth tracking if the app is ever used on a
     MacBook.

## If/when performance becomes an issue
### Tier 1: Low-risk wins
- **Keep meter subscriptions local.**
  - Only meter components should read `store.signal` directly.
  - Avoid reading `store.signal` in large layout components.
  - Consider moving meter hooks into leaf components only.

- **Memoize static subtrees.**
  - Use `React.memo` for panels that do not depend on meter state.

- **Keep hidden views quiet.**
  - If a panel is not visible, avoid doing meter/RTA work for it.
  - Do not keep heavy visual components mounted and updating off-screen.

### Tier 2: Targeted meter optimizations
- **Quantize updates.**
  - Only update meters when the LED row would change, not for tiny value shifts.

- **Silence gating.**
  - Skip updates when RMS is below a floor (e.g., <-60 dB) until it rises again.

- **Shared sampler.**
  - Replace per-meter `setInterval` in `useSampledValue` with a shared timer
    (one interval for all meters).

- **Tooltip policy.**
  - If performance dips, disable tooltips on large meter grids or enable them
    only on hover/selection.

- **Lower non-critical visual cadence.**
  - Keep audio real-time, but consider slower UI refresh for views that are
    informational rather than operational.
  - Good candidates: overview meters, hidden tabs, debug/status widgets.

- **Reduce expensive meter styling if needed.**
  - Blur, glow, and complex shadows on frequently updating elements can be
    surprisingly expensive compared to simpler fills and borders.

### Tier 3: Architectural changes
- **Separate meter store.**
  - Keep meter data in a dedicated Zustand store so engine state changes do not
    trigger meter re-renders, and vice versa.

- **Custom equality for selectors.**
  - Use a comparator that ignores small changes or compares only the fields
    used by a component.

- **Canvas-based meters (if needed).**
  - For very high channel counts, a single canvas draw can be cheaper than many
    DOM nodes.

## Structured performance testing

The goal is to stop guessing and run repeatable tests with a defined setup,
measurement window, and pass/fail notes.

### Recommended tools
- **Activity Monitor**
  - Use for CPU%, Energy Impact, memory, and quick sanity checks.
- **Instruments**
  - Start with:
    - Time Profiler
    - Allocations
    - Leaks
  - Use this when Activity Monitor shows a problem but does not explain why.
- **React DevTools Profiler**
  - Use for UI commit time and render fan-out.
- **Browser/WebView timeline tools**
  - Use for paint/layout spikes if meter-heavy views feel visually heavy.
- **Console logging / app logs**
  - Use to correlate reconnect failures, stream errors, and underrun/overflow symptoms.

### Test matrix

#### 1. Idle baseline
Purpose:
- establish the floor cost of the app when open but not actively mixing

Setup:
- app open
- no input selected, or selected input with no active signal
- stay on a light screen like `Home`

Run:
- 5 minutes

Record:
- CPU%
- memory
- Energy Impact
- any unexpected rerenders or log noise

Pass condition:
- stable CPU and memory
- no continuous growth
- no unexpected visual churn

#### 2. Meter stress test
Purpose:
- measure UI/render cost when many meters are moving

Setup:
- active input device
- multiple hot channels
- open the most meter-dense screen you actually use

Run:
- 5 minutes on:
  - `Home`
  - `Meters`
  - `Gate` / `Dynamics`
  - `Sends`

Record:
- CPU%
- UI responsiveness
- React commit times
- whether scrolling, clicking, or fader moves feel delayed

Pass condition:
- controls remain responsive
- no obvious dropped UI updates
- no major CPU spike when changing views

#### 3. Audio stress test
Purpose:
- verify DSP + UI together under realistic load

Setup:
- realistic channel count
- buses active
- sends active
- gate/dynamics active on some channels
- master/output active

Run:
- 15 to 30 minutes

Record:
- CPU%
- memory
- audible glitches/clicks
- meter lag vs heard audio

Pass condition:
- no audible artifacts
- no progressive lag
- no runaway CPU or memory growth

#### 4. Soak test
Purpose:
- catch long-run drift, leaks, and timer/path instability

Setup:
- realistic service-like state
- input and output active

Run:
- minimum 2 hours
- ideal overnight once later in the project

Record:
- CPU at start / midpoint / end
- memory at start / midpoint / end
- any glitches, drift, reconnect weirdness

Pass condition:
- no audible drift
- no crashes
- memory stays roughly bounded

#### 5. Device churn test
Purpose:
- verify behavior when inputs/outputs are changed or disconnected

Setup:
- active input and output devices

Run:
- while audio is active:
  - change output device
  - clear and reselect input device
  - disconnect/reconnect if possible

Record:
- whether audio recovers
- whether the UI state stays truthful
- whether restart is required

Pass condition:
- either clean recovery or a clearly understood/manual recovery path

#### 6. Laptop power test
Purpose:
- estimate real battery impact if the app is used on a portable Mac later

Setup:
- MacBook on battery
- normal brightness
- realistic service-like app state

Run:
- 30 minutes

Record:
- Energy Impact
- battery percentage delta
- fan/thermal behavior

Pass condition:
- not a blocker for intended session length
- if it is heavy, note that desktop use is the recommended deployment mode

## Suggested experiment discipline
- Change one variable at a time.
- Test in production builds, not only dev mode.
- Record exact screen, channel count, and active features.
- Save short notes after each run:
  - setup
  - duration
  - observed issue
  - whether it reproduced
- If you find a problem, reproduce it on demand before trying to optimize it.

## What to measure later
- CPU usage with 16/32 channels while meters are active.
- React commit time (React DevTools profiler).
- Number of renders per second for key components.
- Energy Impact / battery drain on a MacBook if portable use becomes relevant.
- Memory growth across a 2+ hour soak test.
- Recovery behavior for input/output disconnect/reconnect.
