# Audio Input Stability And Drift Plan

## Purpose
Keep X32 USB ingest stable over long sessions so channel identity never shifts, even when input and output devices run on different clocks.

## Current Status
- `Done`: channel identity stability fix is in place via frame-safe transport.
- `Open`: long-session drift smoothing and stronger observability.

## Implemented (Completed)

### 1. Frame-safe input transport
- Input callback now writes complete channel frames.
- Engine consumes complete frames only.
- Overflow/underflow handling occurs at frame boundaries, not per-sample.
- Result: sample-slip can no longer remap channel order.

### 2. Engine/UI alignment
- Metering paths were aligned to stable frame-based ingestion behavior.
- Post-fader metering support was added for output-facing views.

## Remaining Work (Active)

### P1. Drift control
- Add occupancy-based drift controller for long sessions.
- Keep buffer near midpoint and use controlled whole-frame corrections only when needed.
- Add lightweight smoothing around corrections to reduce artifacts.

### P2. Diagnostics
- Track and surface: frame reads/writes, overflow drops, underflow fills, queue depth trend.
- Add periodic structured log output for rehearsal/service troubleshooting.
- Add warning thresholds for sustained near-empty / near-full buffer conditions.

### P3. Input device robustness
- Prefer configs matching required sample rate and best available channel count.
- Emit explicit warnings when selected device channels are below expected count.
- Persist selected input device metadata for troubleshooting.

### P4. Validation matrix
- 60+ minute run: X32 input + independent output device.
- 60+ minute run: X32 input + X32 output (same-clock baseline).
- Sparse and dense channel activity tests.
- Pass criteria: no channel hopping, acceptable correction rate, no major artifacts.

## Acceptance Criteria
- No channel index migration during extended sessions.
- Drift correction events are bounded and observable.
- Diagnostics provide enough data to explain instability reports quickly.

## Notes
- This file should stay concise and operational.
- Keep only active items here; move finished details into commit history or dedicated implementation notes.
