# Performance Notes

## Service workflow measurements (Dec 20, 2026)

All measurements below used a development Mac with an M1 Max. The CPU,
memory, latency and stability of the Intel iMac with real devices still
need to be measured. Keep the existing feed available during rehearsal.

### Reproduce the checks

```sh
npm ci
npx --no-install playwright install webkit
npm run build
npm run test:webkit

cd src-tauri
cargo test --workspace --all-targets --locked
cargo test --release --locked -p mxyzptlk_audio_engine --test render_load -- --ignored --nocapture
cargo test --release --locked -p mxyzptlk_audio_engine measure_resampler_cpu -- --ignored --nocapture
MXYZPTLK_SOAK_MINUTES=480 cargo test --release --locked -p mxyzptlk_audio_engine --test live_session -- --ignored --nocapture
```

### Live audio

| Simulated check | Observation |
| --- | --- |
| 32 inputs, 16 buses, 48 kHz, 256 frames | Median time to render 10 seconds fell from 0.517 to 0.240 seconds dry, and from 0.766 to 0.492 seconds with 16 compressors and EQ. |
| Input started 21.33 seconds before Program | 1,021,952 frames previously counted as dropped while nobody was reading. No dropped frames or stale queue on the new path. Raw recording has its own queue. |
| Unequal and changing packet sizes | 192 combinations across input, Program and Monitor including 44.1/96 kHz cases passed the packet stress probes. |
| Eight simulated hours at 48 kHz | 1,382,400,000 frames in about 25 minutes of wall time, with no rejected or trimmed input frames or input underruns. All three effects, active processing, sends, RTA, a changing source clock and 576,000 signal reads were included. |

The paired render comparison alternated the old and new engine, with six
measurements per version. Output checksums matched. The render benchmark
omits effects, device callbacks and WebKit. A repeat on the review code
took 0.250 seconds dry and 0.499 seconds with processing. The accelerated
session also excludes Core Audio, disk, USB and the WebView. It cannot
establish real-time deadline or hardware behavior.

Input and Monitor adapt their queue targets to recent callback sizes.
With 256-frame callbacks at 48 kHz the typical reserves are 1,024 frames
for input (21.3 ms) and 576 for Monitor (12 ms). Larger packets need more
reserve. These queue readings exclude the other sources of end-to-end
latency. A device handoff discards old partial blocks to avoid replaying
them. Expect a brief break during a switch.

Use **48 kHz → Mark now** after setup to separate changes from the session
totals. A drop counts frames. An underrun counts a failed read. A device
overload counts a driver report and cannot be converted directly to lost
frames. A single physical incident can affect more than one path. Direct
sample-rate operation does not rule out corrections for device clock drift.

### WebView

The fader bank now repaints only lamps that cross a threshold. The glow
switches with the lamp instead of animating shadows on every sample. RTA
processing runs only for a visible spectrum. Meter pages use canvas and
buttons, faders and labels keep their normal input behavior. A production
WebKit sweep at 1920×1080 delivered all 96 gain updates with one and with 32
moving inputs. Input timings in `scripts/bench-meters.cjs` include Playwright
pacing and a simulated receiver. They do not measure audio latency.

Repeatedly dismissing a screen while its CSS transition was running also
kept removed controls alive in WebKit. The console tabs and label editor
now update immediately. The EQ and meter views release canvas storage on
cleanup. `scripts/check-screen-lifetime.cjs` keeps a reference across each
screen change to verify that the old buffers have been released.

In a separate system WKWebView probe, 145 rapid icon-picker open/cancel
cycles left 145 native fieldsets and 290 CSS animations after a four-second
pause. With the picker entrance effects removed, the same test left one
fieldset and no CSS animations. WebContent RSS at the end went from
292 MiB to 235 MiB. This used simulated devices in an offscreen test
window. Heap counts and RSS measure different things. Recheck memory on the
actual machine across a full rehearsal, including rapid screen changes.

For a deployment test, use the [production checklist](PRODUCTION_CHECKLIST.md)
and `scripts/soak.sh`. Keep a **Report** snapshot before and after the test,
plus Activity Monitor readings for the app, WebContent and GPU processes.
React Scan is opt-in during development and excluded from packaged builds.

## Earlier meters page fader sweep (Dec 17, 2026)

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

## Console interaction checks

After the production build and WebKit setup above, run an individual
sweep with `node scripts/bench-meters.cjs` or the console checks with
`node scripts/check-console.cjs`. Both serve the app on loopback and use
a simulated input. Timing varies with load.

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
establish that the reported UI-only crash is fixed. Use a release build,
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
   - `MXYZPTLK_SCAN=1 npm run tauri dev` opts into React Scan for debugging.
     Run any comparison with the packaged, uninstrumented build as well.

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
