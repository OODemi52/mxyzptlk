# Mixer UI Conventions

This records the existing design, not a replacement theme. Preserve the
hardware-like controls and the established fader-bank / console / inspector
arrangement when adding features.

## Layout

- `src/App.tsx` owns the window grid and the top status bar. Keep the bar
  draggable around audio, recording, playback, and recovery actions. The window
  itself never scrolls. Long lists and exceptional content scroll inside the console.
- Fader strips keep a consistent shell, height, spacing, scribble strip, and
  right-aligned track. Main LR must retain its dedicated width and full-height
  meter. Switching banks or console screens must not animate faders into place
  or change the surrounding layout's size.
- The main screen keys and shortcuts call `setActiveTab`, which also closes
  Utility or Mute Groups. Pressing the active overlay key again returns to
  the previous screen.
- Keep overviews and graphs in the console. Use the inspector for detailed
  controls for the selected strip, processor, band, or send. Changing screens
  or strips exits the temporary Monitor view. Mute group keys stay in place.

## Shared Style and Controls

`src/styles/global.css` owns the palette, typography, HeroUI sizing adapters,
fader treatment, and window transparency. Its `ink`, `ink-muted`, `panel`, and
meter colors are the starting point for new UI. Do not add a second root
background or new gradient behind the main regions.

- Keep HeroUI for interactive component behavior. Reuse `LedButton`,
  `AppSelect`, `AppTooltip`, and `InputGainKnob` from `src/components/ui`.
- Reuse `FaderGainSlider` from `features/fader-bank/fader/components` for level
  controls. Preserve its cap, track, scale, and delayed bottom tooltip; no blue
  HeroUI end caps or new slider proportions.
- Button typography stays compact and semibold with restrained tracking.
  Console navigation has its own existing size override. Do not change global
  typography to accommodate one screen.
- Primary console tab keys remain black with their established selected text
  colors. Preserve the gray/macOS window-colored tab container and its rounding.
- Keep depth and lighting on the hardware keys. Use flat controls inside the
  display. `src/styles/console.css` defines the tabs, meters, and graphs.
  `src/styles/inspector.css` sizes the detail controls for the available space.
- Keep keyboard focus, accessible names, disabled states, and native pointer
  capture behavior. Do not trade away interaction behavior for styling.

## Audio Meaning

- Fader labels show gain in dB; meter labels show measured signal level in dBFS.
  They are different quantities. Send APIs use linear amplitude, so convert at
  the UI boundary with `features/routing/send-level.ts`.
- A send fader's bottom is silence (`−∞`), not unity. A meter or graph must name
  the actual backend tap. Do not use a post-processing reading as an input
  detector measurement or show a fabricated moving detector dot.
- Solo affects the monitor, never the program. Playback opens paused and
  monitor-only; program enable and return-live must be explicit and legible.
- Destructive/replacing operations need confirmation. Recover/import must not
  silently overwrite source audio or a saved profile. Async failures remain
  visible even if the user leaves the originating screen.

## Code and Performance

- Keep simple feature names. Feature-local hooks, components, stores, and helpers
  belong in `src/features/<feature>`; typed IPC belongs in `src/services/api`.
  Share reusable visual controls in `src/components/ui`, not duplicated pages.
- Keep meter/RTA/progress subscriptions in leaf components. Reuse shared
  timers and status query caches; always clean up on unmount and pause hidden
  visual work. Use `MXYZPTLK_SCAN=1 npm run tauri dev` for opt-in React Scan
  debugging. Leave instrumentation out of release packages.
- Use the tracked write queue for gestures and the mixer transaction barrier
  for profile/source changes. Rehydrate from Rust after an operation fails.
- Test behavior and units. For styling changes, inspect the actual WebView at
  the deployment size; a passing build or CSS comparison is not visual QA.

Input delay and the Home insert placeholder are not implemented processing.
Keep unavailable controls honest until those features have a real signal path.
