# Development notes

[Back to the mixer](../README.md)

## Current Status

The live-mixing and record/remix workflows are implemented. A complete rehearsal on the target iMac is still required.

- 32-channel engine with explicit input patching
- channel/bus EQ, dynamics, sends, routing, linking, and mute groups
- smoothed fader, pan, mute, sends, polarity, processing-bypass, and EQ-type changes
- program-safe Solo with a separate PFL/AFL monitor path
- independent program and headphone devices with exact-device recovery
- durable last-session autosave, block-coherent profile recall, and profile backups
- aligned, unprocessed multitrack WAV capture from the X32 input
- recorded-session playback, seeking, A/B loops, saved remixes, and stereo export
- independent stereo reverb, delay and chorus returns with per-effect bus routing
- channel, bus, raw input, output and effect meters with on-demand RTA
- 8 or 16 faders, sends on faders, editing menus, control tips and processing presets
- per-path diagnostics, a soundcheck mark, recent events and a copyable report
- macOS WebView termination detection and UI-only recovery while audio stays live

The memory-growth report is open until a release build passes a sustained test on the iMac. Live stereo-reference capture and DAW-style editing are outside the current scope. Hardware-specific release
requirements and the service-day procedure are in
[`PRODUCTION_CHECKLIST.md`](../PRODUCTION_CHECKLIST.md).

For the church iMac and ATEM, follow the [rehearsal handoff](../REHEARSAL.md).

## Product Principles

1. Safety over flexibility.
2. Opinionated defaults over blank-slate configuration.
3. One-click service-state transitions over manual multi-control edits.
4. Stream/media reliability independent from FOH drift.

## Service-day problems to solve

1. Wrong mic class used in wrong service moment.
2. FX leaking into speech/testimony paths.
3. Inconsistent speech technique (distance/level variation).
4. Open-mic bleed and monitor spill during speech.
5. Stage source volume inconsistency (player-controlled amp/gain).
6. Limited staffing: system must be operable without a dedicated always-on engineer.

## Future improvements

These ideas are under consideration for future versions.

### Guardrails

- [ ] Channel role templates (`Pastor`, `Minister`, `Lead Vocal`, `BGV`, `Testimony`, `Instrument`).
- [ ] Role-based defaults for EQ, dynamics, gain ranges, FX sends.
- [ ] FX allow/deny policy by role (e.g., testimony dry by default).
- [ ] Protected controls mode (lock advanced controls during live service).
- [ ] Quick "speech-safe" and "music-safe" scene buttons.

### Service transitions

- [ ] One-click scene states (`Worship`, `Sermon`, `Testimony`, `Altar Call`, `Transition`).
- [ ] Scene transition guardrails (mute groups, fade times, rollback).
- [ ] Scene diff preview before apply.
- [ ] "Panic/Recover" scene.

### Speech reliability

- [ ] Speech-oriented gate/expander presets by mic class.
- [ ] Optional automix-lite behavior for spoken mics (open-mic count control).
- [ ] Pastor priority ducking for music bed where needed.

### Stage and monitor controls

- [ ] Monitor-focused utility view (identify likely bleed contributors quickly).
- [ ] Per-role high-pass defaults and quick-tune helpers.
- [ ] Instrument channel governance presets (DI/amp assumptions + safe ranges).

### Operator experience

- [ ] Role dashboard with large, low-risk controls for volunteer operation.
- [ ] "What changed" audit panel for last scene/operator actions.
- [ ] Service checklist mode (pre-service line check, speech check, transition checks).

### Packaging and distribution

- [ ] Signed release artifacts for church install path.
- [ ] Auto-update flow or one-click installer distribution process.
- [ ] Release notes template focused on service impact and rollback steps.

## Engineering Notes

The app uses Tauri, React and a Rust audio engine. The
[WebKit fader test](../PERFORMANCE_NOTES.md) simulates one and 32 active channels.

See [input channel stability](../INPUT_CHANNEL_STABILITY_PLAN.md) for the history
of the frame transport changes. Check [performance notes](../PERFORMANCE_NOTES.md)
for the current tests and hardware limits.

## Development Commands

```bash
npm ci
npm run dev
npm run lint
npm run typecheck
npm test
npm run build
npx --no-install playwright install webkit
npm run test:webkit
npm run tauri dev

cd src-tauri
cargo test --workspace --all-targets --locked
cargo clippy --workspace --all-targets --locked -- -D warnings
cargo check --target x86_64-apple-darwin --locked
```

The browser tests serve the production build on loopback and simulate the
native bridge. For an optional development render trace, start Tauri with
`MXYZPTLK_SCAN=1 npm run tauri dev`. The scan script stays outside the app's
public assets. Leave tracing off for timing comparisons.

See [the completion plan](../COMPLETION_PLAN.md) for the design rules and remaining checks.
