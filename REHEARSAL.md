# Mxyzptlk rehearsal kit

For a headset-only demo or a test with the iMac's headphone jack, start with
[HEADSET_DEMO.md](HEADSET_DEMO.md). The steps below cover HDMI to the ATEM.

This is an internal release candidate, not a tested replacement for the current
Sunday signal path. Keep the Scarlett path working throughout rehearsal.

1. Unzip the kit on the iMac. Move **Mxyzptlk.app** into Applications and open
   it. This build is ad-hoc signed, not notarized. Do not disable system
   security to install it. Note the iMac model, macOS version and installed
   Safari version; see the compatibility floor in **PRODUCTION_CHECKLIST.md**.
2. In **Setup**, select the X32 as input, HDMI to the ATEM as program output,
   and headphones as monitor. Grant macOS audio-input access when prompted.
   Check that all three devices say **Running** and Utility shows **32 input
   tracks**. Start with the intended 48 kHz setup.
3. During rehearsal, with OBS recording locally rather than streaming, check
   left/right identification through the ATEM and listen to that recording.
   Verify faders and mute change the program, while Solo changes only the
   headphones. Test the Scarlett changeover without summing both sources.
4. In **Utility**, choose an existing folder on the recording disk and record
   identifiable inputs. Allow about 22 GB/hour at 32 channels/48 kHz, plus
   headroom. Stop and finalize. After the live rehearsal, open the session in
   **Library → Recordings**, remix in headphones, export stereo, and listen in
   another player. Verify that switching back to Live restores the service mix.
5. Before first live use, run the fault checks and the eight-hour soak in
   **PRODUCTION_CHECKLIST.md**. The optional `scripts/soak.sh` in this kit
   samples both native and WebView processes without installing anything.

**Go/no-go:** Keep the existing path primary until the final OBS recording,
raw tracks, monitor isolation, reconnection and soak all pass on the actual
system. If a check fails, keep the app logs, soak CSV and a short test capture;
those identify which part of the chain needs work.
