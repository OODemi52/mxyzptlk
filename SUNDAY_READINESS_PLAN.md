# Remaining Feature Plan

Dates: Wednesday, March 18, 2026 through Sunday, March 22, 2026

## Current Status

`Output + Master` is functionally acceptable for now and no longer an active build slice.

Observed status:
- output device selection works
- output audio is working in normal use
- no obvious clicks or glitches heard during normal use
- input/output switching is generally working
- disconnect/reconnect is partly working, but still not reliable enough to call hardened
- app has been left running for about 1.5 hours without obvious failure

What is still deferred from that slice:
- formal long-run stability testing
- formal drift testing
- predictable device disconnect/reconnect recovery
- possible resampler replacement only if later testing shows real problems

## Working Model

1. Pick one feature slice.
2. Decide exact behavior.
3. Implement it fast.
4. Review the design and UX.
5. Do a short reality check.
6. Move on.

## Active Feature Order

## Feature 1: Bus + Sends Slice

Status:
- complete enough to move on

What is now in place:
- send level control
- send mute/on-off
- `Sends on Fader`
- bus routing to LR
- persisted bus/send settings
- real send tap points:
  - `Pre EQ`
  - `Post EQ`
  - `Pre Fader`
  - `Post Fader`
- tap-point editing in `Routing` and `Config`

Deferred from this area:
- separate user-configurable mute-follow behavior
- stereo-linked bus semantics
- FX return semantics

## Feature 2: Source Patching Slice

Status:
- complete enough to move on

What is now in place:
- each channel has a real source assignment
- source can be:
  - `Off`
  - `Input N` from the currently selected input device
- duplicate assignments are allowed
- assignments persist with the profile
- `Config` contains the real source selector

Notes:
- this is intentionally scoped to the currently selected input device
- true multi-device input sourcing is deferred
- allowing duplicate source assignment now covers the practical groundwork for split-source workflows

## Feature 3: Linking Slice

Status:
- complete enough to move on

What is now in place:
- fixed adjacent-pair linking only
  - channels: `1/2`, `3/4`, `5/6`, ...
  - buses: `1/2`, `3/4`, `5/6`, ...
- linked channels and buses now sync:
  - fader
  - mute
  - solo
  - route to LR
- enabling a link copies the source strip's linked control values to its partner
- linked state is visible on the strips
- linked state persists with the profile
- bus pan is now implemented and usable

Notes:
- do not try to make linking fully generalized yet
- bus linking is included here, not treated as a separate routing slice
- first pass should link only the controls with immediate operator value
- later expansion can add:
  - stereo balance mode for linked channel and bus pairs
  - linked EQ / gate / compressor mirroring
  - optional linked input gain behavior or copy-to-partner action
  - optional linked send mirroring where it makes operational sense
  - optional routing overrides only if real use exposes a need
  - inspector quick actions for link/bus-pan controls

## Feature 4: Mute Groups Slice

Status:
- complete enough to move on

What is now in place:
- 8 mute groups
- editable group names
- channel and bus membership assignment
- latched active/inactive behavior
- compact quick-access mute group buttons in the inspector
- dedicated `MUTE GRP` console page for setup/editing
- overlap-safe mute resolution
  - a member stays group-muted while any active assigned group still contains it

Notes:
- this is operational control, not routing
- keep it simple and reliable first
- current UI keeps manual mute and group mute visually separate

## Feature 5: Solo Monitoring Slice

Done enough means:
- solo does not affect the program/LR mix
- solo feeds a dedicated monitor/control-room path instead
- PFL/AFL behavior is defined clearly enough to trust

Notes:
- current solo behavior is not correct for mixer-style monitoring
- this should be treated as a safety/monitoring feature, not a polish item

## Feature 6: Scribble Strip Slice

Status:
- complete enough to move on

What is now in place:
- editable channel names
- editable bus names
- editable channel colors
- editable bus colors
- Setup-based label editor with one scrollable channel/bus list
- shared scribble-strip label component on channel and bus strips
- names now show in the strip label area and persist with the profile
- key selection surfaces now reflect the same name/color identity:
  - console selection card
  - inspector header
  - `MAIN` title
  - `SENDS` title

Notes:
- high immediate operator value
- lower implementation risk than scenes or FX
- icons are intentionally deferred
- deeper visual polish is intentionally deferred to the later UI pass

## Feature 7: Scenes / Snippets / Cues Slice

Done enough means:
- save and recall full scenes
- save and recall partial snippets
- cues can sequence recalls if needed

Notes:
- scenes = broad console snapshots
- snippets = partial targeted recalls
- cues = ordered recall flow
- useful, but more state-heavy and easier to get wrong than scribble strips

## Feature 8: FX Slice

Done enough means:
- at least one good shared reverb path
- at least one good shared delay path if needed
- channel send -> FX bus -> FX engine -> return -> LR
- return levels are controllable like a real mixer workflow

Notes:
- do not build this as a throwaway MVP if you intend to rely on it
- buses and sends need to stay trustworthy under FX load

## Feature 9: Validation + Operator Confidence Slice

Done enough means:
- the features you actually plan to use are stable enough to trust
- you know what will be used on Sunday and what will be ignored
- obvious failure paths have been exercised at least once

## Deferred Engineering Work

These matter, but do not block current feature work unless they start causing real failures:

- formal drift test procedure
- formal long-duration stability test
- automatic device reconnect recovery
- output/input error recovery hardening
- resampler replacement with a more proven library if testing exposes artifacts, drift, or stability issues
- master EQ/compressor expansion
- true multi-device input sourcing
- insert routing
- keyboard shortcuts / hotkeys

## Resampler Position

Current position:
- keep the existing custom adaptive resampler for now
- do not replace it just for theoretical cleanliness
- replace it later only if testing reveals audible artifacts, drift, or reliability problems

Reason:
- current informal testing is good enough to keep building
- the app needs more feature coverage before deeper hardening work becomes worth the time

## Immediate Next Move

Next feature to work on:
- `Solo Monitoring` if a distinct monitor path becomes important
- otherwise move to `Scenes / Snippets / Cues` or `FX` based on actual Sunday needs
