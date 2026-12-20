# Production Checklist

This is the release gate for using Mxyzptlk during a service. Passing the
software build is necessary, but the app is not cleared for live use until the
target Intel iMac, its installed macOS/WebKit version, and the real audio
devices pass the hardware checks below.

## Choose the signal path before rehearsal

Keep the regular feed on air while testing. Identify all 32 channels arriving
from the X32 card on the iMac. If the mapping already works, leave it in place.

1. **Headset check.** Choose the wired USB headset as **Program**. Disarm
   **Monitor**. Start at low volume and check speech, music and a mute. Solo is
   audible only on a separate Monitor. Leave the regular Dell feed untouched.
2. **Stereo line test.** Off air, photograph the current Scarlett settings and
   cabling. Only proceed if both inputs can be freed together. With the path
   muted and gains low, connect the Mac's 3.5 mm stereo headphone jack to the two
   ¼-inch line inputs with a stereo TRS to dual TS cable. Use the jack for
   **Program** and the wired USB headset for **Monitor**. Record the Scarlett
   stereo pair on the Dell with OBS Mono off. Verify left and right separately.
   Restore both original connections, settings and audio after the test.
3. **HDMI alternative.** To keep both Scarlett inputs available, try **Program**
   over HDMI to a spare ATEM input and **Monitor** on the USB headset. Match
   the ATEM video format and choose **On** for the HDMI audio channel so camera
   cuts leave the mix audible. Check the USB feed in OBS on the Dell.

See the [headset demo and wiring checks](HEADSET_DEMO.md) for details.
Choose one source at a time in OBS. Two copies of the mix can have different
latency. Before a live changeover, verify a working fallback and rehearse the
switch. A Scarlett with both inputs repatched cannot carry the usual standby
feed at the same time.

## App Setup

- Select the exact input device and confirm the expected channel count.
- Check the selected Program and Monitor for the chosen path. Monitor needs a
  running Program and a separate device. Keep macOS alerts off both feeds.
- Open **48 kHz** and check status, width and rates. After setup, press
  **Mark now**. Inspect **Since mark** and **History** after each test.
  Keep a **Report** snapshot with the build ID and rehearsal notes.
- Prefer 48 kHz throughout the mixer, macOS devices, ATEM, and OBS.
- Leave the limiter ceiling at the safe default of -1 dB unless there is a
  measured reason to change it.
- Start in PFL mode. With no Solo active, the monitor is the complete final
  program mix. A Solo changes only the monitor path and never the program.
- Save a named profile after routing, channel processing, and labels are
  verified. Solo selections are intentionally not saved.
- Keep playback monitor-only unless deliberately sending recorded material to
  the stream. Playback needs a running program device even when program audio
  is silenced, because that output clocks the engine.
- For each effect in use, prepare an unused send bus in Effects. This removes its dry
  Main LR route. Verify channel sends, the bus fader/mute, and the return level;
  save the service profile after listening to speech as well as music.

## Recording and Remix Acceptance

- Choose an existing recording folder on the mounted drive in Recorder. If the
  drive is missing the app refuses to create a substitute. Allow about 22 GB/hour for 32 input
  tracks at 48 kHz, plus exports and free-space headroom. Use a local drive that
  passes the sustained-write test; the app reports disk errors but does not
  currently reserve space or predict a full disk.
- Record identifiable signals on all 32 X32 channels. Confirm track identity,
  shared start/end frames, no drift, and an uninterrupted timeline across an
  hourly segment boundary. Verify app faders, mutes, EQ, and input recovery fades
  do not alter the raw captured samples.
- Stop and reopen the session in Library → Recordings. Confirm playback starts
  paused, disconnects live input, and is inaudible on the program until explicitly
  enabled. Check pause, seek, A/B loop, EOF, headphone monitoring, and return-live.
- Save a remix, reopen it, and confirm processing and routing are retained while
  the original source WAVs are unchanged. Export and listen to the stereo file
  in an independent player, including the beginning, ending, and effect tails.
- Test a slow/full/disconnected recording drive using disposable test sessions.
  Failure must be visible and must not stop the live program. Recover the session
  and confirm it exposes only the aligned, continuous portion that was saved.
- Kill only the WebView during capture: recording and program audio must keep
  running and reappear with the correct status after UI recovery. Separately
  test a whole-process interruption on a disposable capture, then use Recover.
- Close during an export; cancellation must finalize its partial files. Starting
  another export must create a new destination, never replace source tracks.
- Export/import a named profile. Import must not change the current mix or device
  selection, and a conflicting profile name must require a different name.

## Before Every Service

- Launch the release build, not the Vite development server.
- Confirm Input, Program Output, and Monitor Output all report **Running**.
- Confirm the selected device names are the intended physical devices.
- Play a known stereo left/right identification file through the full path.
- Confirm OBS is set to 48 kHz and receives both sides of Program.
- Confirm the standby source reaches OBS, then mute it again.
- Move a fader, pan a source, toggle mute, and Solo a channel while listening
  for clicks and confirming Solo does not alter the OBS program.
- Recall the service profile and verify the visible state matches the heard
  state.
- Check that the log folder opens from the app.
- Confirm Live mode, the intended recording drive, and sufficient free space.
  If recording, start a brief test, stop/finalize it, and confirm all tracks appear.

## Fault Checks Before First Live Use

Run these checks off air at low volume with a known test signal.

- For removable USB or HDMI Program, disconnect and reconnect the device.
  The app should show the failure, retry only that device, and resume audio
  once callbacks return. Test a headphone jack separately. macOS may move
  audio to the speakers without changing the device identity. Verify the
  physical destination by ear.
- Disconnect and reconnect the input interface. The program must fail safe,
  show the error, and recover without selecting an unrelated device.
- Disconnect the separate Monitor device. Program must continue unchanged.
- Power-cycle each interface in use during a dedicated equipment test.
- Put the iMac to sleep and wake it only during testing; do not allow automatic
  sleep during a service.
- Close and reopen the app and confirm the last session and named profiles are
  intact.
- Force a WebView/UI termination during a test. Audio must continue, the UI
  must reload and rehydrate from Rust, and the recovery notice must appear.

## Soak Gate

On the actual Intel iMac, run the release build with all 32 inputs and realistic
DSP, effects, meter, and RTA activity for at least eight hours. Include a full
service-length multitrack capture and a separate playback/remix/export session.

Record memory and CPU at launch, 30 minutes, two hours, and eight hours. Pass
only if:

- the WebView memory reaches a stable operating range instead of growing
  without a floor;
- there are no WebView termination/recovery events;
- audio has no clicks, dropouts, accumulating latency, or channel swap;
- input, program, and monitor status remain Running;
- logs contain no repeated overflow, underflow, or recovery loop.
- recording progress remains current, the disk queue never overflows, and saved
  files have the expected aligned length.

Use the uninstrumented packaged app for this soak. React Scan is available
only during development via `MXYZPTLK_SCAN=1 npm run tauri dev`.

For unattended sampling, identify the mixer PID and **its own** WebContent PID
in Activity Monitor (not a Safari tab). In Terminal, run
`sh scripts/soak.sh MIXER_PID WEB_CONTENT_PID service-soak.csv` from the project
or rehearsal folder. Use actual numeric PIDs. No Node or developer tools are
required. It creates a new CSV and ends after eight hours or if either process
disappears, without touching audio. RSS is resident memory, not proof of a
leak; compare trends across equivalent mixer workloads. A clean CSV alone is
not a substitute for listening and checking the saved recording.

## Known Release Gates

- Build a fresh native x86_64 release artifact from the validated source. A
  cross-target compiler check is not an installed Intel runtime test. Verify
  signing, hardened-runtime settings, and the audio-input entitlement on that
  actual artifact; internal ad-hoc builds are not notarized distribution builds.
- Confirm the exact iMac model, macOS version, installed Safari/WebKit, ports,
  and HDMI adapter. The bundle requires macOS 11+, and the UI needs at least
  [Safari 16.4's rendering features](https://tailwindcss.com/docs/compatibility);
  a stock install of Big Sur alone is not sufficient. Apple provided
  [Safari 16.4 for Big Sur and Monterey](https://support.apple.com/en-us/102843).
- Verify the confirmed X32 feed exposes all 32 channels on the real iMac; confirm
  the Scarlett model and separate standby routing.
- Install and test a native x86_64 build on the real Intel iMac.
- Sign and notarize the release artifact before distributing it outside the
  team.
- Confirm the release contains no debugger script. Check a cold launch with
  Wi-Fi disconnected, including meters and a control change. CSP hardening and
  target-WebKit validation remain separate from bundling (see `SECURITY.md`).
- The current limiter is a stereo-linked lookahead sample-peak limiter with
  headroom; it is not a certified true-peak broadcast limiter.
- Resampling uses a fixed-memory, band-limited filter with approximately
  1.2–1.3 ms lookahead at the intended 44.1/48/96 kHz rates. Its improved rejection
  costs more CPU than the old cubic interpolation; measure the complete workload
  on the Intel iMac. Native 48 kHz device operation remains the intended setup.
- Rehearse the chosen reverb, delay and chorus settings. Check that bypass,
  post-fader sends and returns behave correctly when switching between music
  and speech. Use OBS for a stereo reference recording.
- Visual checks on the target WebKit/display and the memory soak remain open.
  Subscription cleanup and recovery changes are not proof that the reported
  WebView memory-growth/crash problem is completely fixed.
