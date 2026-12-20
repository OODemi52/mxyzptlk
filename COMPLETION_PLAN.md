# Completion Plan

Mxyzptlk is a church livestream mixer and multitrack recorder. The X32 supplies
32 separate input channels to the iMac. The app produces an independent stereo
program mix for ATEM/OBS and a separate headphone monitor mix. Recordings must
reopen for remixing through the same mixer without changing the original tracks.

## Design rules

- Preserve the established appearance. Keep HeroUI and React Scan.
- Keep the fader bank, console, and inspector in their existing regions. No
  whole-window scrolling or layout changes when switching console screens.
- Share typography, spacing, colors, and controls rather than restyling screens
  independently. Preserve the physical feel of controls outside the console.
- Make the inspector follow the selected task and strip. Avoid unrelated controls.
- Use plain feature, file, variable, and function names. Keep reusable UI in
  components/ui, feature behavior in features, IPC in services/api, and audio
  processing separate from device management, persistence, and disk workers.
- Never put disk I/O, unbounded queues, allocation-heavy work, or blocking control
  locks in an audio callback. A UI or recorder fault must not stop program audio.
- Add regression tests with fixes. A successful build is not hardware validation.

## Milestones

1. Reliability: safe profile recall and autosave, consistent gain units, smooth
   mix changes, bounded UI subscriptions, explicit monitor/program behavior, and
   measured DSP correctness.
2. Recording: all incoming channels before app processing, aligned WAV tracks,
   session metadata and mixer snapshot, bounded buffering, visible write/dropout
   failures, safe finalization and recovery of interrupted recordings.
3. Remixing: explicit Live/Playback modes, play/pause/seek/loop, session library,
   unchanged original audio, stereo export, and an optional live stereo reference.
4. Workflow: useful setup/library/utility screens, contextual inspector, shared
   stereo reverb, coherent scene management, and consistent existing UI controls.
5. Release: automated checks plus long-run tests on the actual Intel iMac, X32,
   ATEM, headphones, and OBS. Test memory stability, device recovery, disk faults,
   UI termination, channel alignment, and stereo routing.

## Release boundaries

- No full DAW editing, comping, or arrangement tools in this scope.
- Source recordings contain what the X32 sends; app recording cannot undo any
  upstream processing or clipping.
- Recording failures must be explicit, never silently shorten individual tracks
  or disturb the live mix. Switching to playback must be deliberate.
- Exact iMac model/macOS and output adapter are required for release validation,
  not for beginning development. Multichannel input availability is confirmed.
- Profile recall must not report failure after silently changing the mix. Fully
  coherent block-boundary scene recall is implemented and covered by concurrent
  recall tests; hardware listening checks remain required.

## Implemented in the initial completion pass

- Profile write barriers, durable commit-before-recall, block-coherent parameter
  and routing snapshots, and versioned profile JSON backup/import without recall
  or name overwrite.
- Correct linear/dB send conversion; smoothed sends, polarity, processing bypass,
  and EQ-type changes. Input handoff now allocates/reclaims on the control thread;
  resampling is band-limited with fixed processing storage.
- Shared timer lifecycle fixes, bounded status polling, and async UI recovery
  cleanup. React Scan remains enabled; no dependency or global-style changes.
- Raw multitrack recording before app DSP, aligned float WAV segments, visible
  fault handling, durable metadata, and non-destructive interrupted-session
  recovery. Recording is independent of program output and the WebView.
- Session library, monitor-only playback, play/pause/seek/A–B loop, original live
  mix restoration, separate saved remix settings, and isolated stereo export.
- Shared stereo send reverb with explicit bus preparation, smoothed enable/return,
  profile/remix persistence, and exported effect tails.
- Contextual inspector, correct bus/master processing screens, explicit
  playback-to-mixer navigation, and visible asynchronous command failures.
- Once-only file finalization for window close and application Quit, with new
  recording/playback/export starts blocked during shutdown.
- Monitor-only intent closes the program gate before a pending playback source
  can apply its remix to live audio. Returning live clears playback-owned EQ,
  dynamics, limiter, and reverb history without discarding normal live-recovery
  tails. Regression tests cover paused/EOF playback and backed-up handoffs.

## Initial completion pass: validation and remaining gates

- Baseline: typecheck, lint, and 57 Rust tests passed before changes.
- Recovery snapshot: .checkpoints/pre-completion-source.tar.gz (source only).
  This checkout has no .git directory; establish version history before deployment.
- Final automated validation: 94 app/backend tests, 88 audio-engine tests, and
  48 frontend tests passed. One manual resampler benchmark is intentionally
  ignored by the normal suite and was run separately in release mode.
- Frontend production build/typecheck, ESLint, Rust formatting, strict workspace
  Clippy, the native optimized Rust build, and the x86_64 macOS compiler check
  passed. These are not packaged-release or hardware-runtime checks. Vite still
  reports the existing large-main-chunk warning (approximately 823 kB minified
  JavaScript).
- Global CSS, React Scan's entry-point setup, package dependencies/lockfile,
  knobs, strip shells, and console navigation styling match the source checkpoint.
  The old input-only `full-height-input-meter.tsx` wrapper was replaced by the
  shared channel/bus `processing-meter.tsx`; its original is recoverable from
  the checkpoint.
- Visual WebView verification, the actual Intel iMac/X32/ATEM/OBS signal path,
  sustained disk throughput, and the eight-hour memory/CPU soak remain open.
  Do not consider the reported UI crash fixed solely from code changes/tests.
- Optional live stereo-reference capture, additional effects, input alignment
  delay, and inserts remain follow-up features. Multitrack capture and offline
  stereo export are present; a full DAW is not the target.
- `DESIGN_SYSTEM.md` records existing UI conventions; `PRODUCTION_CHECKLIST.md`
  contains the concrete service-day and hardware acceptance checks.

## Rehearsal candidate — November 29, 2026

- Local-only startup dependency for React Scan; local IPC queries and mixer
  commands execute with no internet connection. No control or layout redesign.
- Device negotiation prioritizes stereo output and the requested input width
  across supported rates, including signed 32-bit PCM. Raw recording uses one
  snapshot of the actual input stream, independent of the program output.
  Missing custom recording folders fail closed.
- RTA publishes spectra for the measured selection only, with precomputed
  frequency ranges and no idle bin payload. Playback and export share one
  block reader with bounded memory and seek/short-read regression coverage.
- 99 backend + 89 engine + 51 frontend/tool tests passed; one opt-in DSP
  benchmark is excluded from the regular suite. Strict Clippy, rustfmt,
  ESLint, TypeScript and the frontend production build passed.
- An isolated packaged ARM build on the development Mac started with output
  unarmed, reported UI ready, and recovered after forced WebContent termination
  in 468 ms without restarting the mixer. This did not exercise live audio.
- Built the Intel app and verified architecture, ad-hoc signature, hardened
  runtime and audio-input entitlement. This is not notarization or an Intel
  runtime test. The remaining deployment gates are on the church rig: see
  [REHEARSAL.md](./REHEARSAL.md). Keep the existing path primary until they pass.
