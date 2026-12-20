# Mxyzptlk rehearsal kit

For a headset-only demo or a test with the iMac's headphone jack, start with
[HEADSET_DEMO.md](HEADSET_DEMO.md). The steps below cover HDMI to the ATEM.

Keep the Scarlett path working throughout rehearsal. Test the complete signal
path before using Mxyzptlk for a service.

1. Unzip the kit on the iMac. Move **Mxyzptlk.app** into Applications and open
   it. If macOS blocks the app, follow the [first-launch instructions](MAC_INSTALL.md).
   Note the iMac model, macOS version and installed Safari version. See the
   compatibility requirements in **PRODUCTION_CHECKLIST.md**.
2. In **Setup**, select the X32 as input, HDMI to the ATEM as program output,
   and headphones as monitor. Grant macOS audio-input access when prompted.
   Check that all three devices say **Running** and Recorder shows **32 input
   tracks**. Click **48 kHz → Mark now** once the paths are stable.
3. During rehearsal, with OBS recording locally rather than streaming, check
   left/right identification through the ATEM and listen to that recording.
   Verify faders and mute change the program, while Solo changes only the
   headphones. Test the Scarlett changeover without summing both sources.
4. In **Recorder**, choose an existing folder on the recording disk and record
   identifiable inputs. Allow about 22 GB/hour at 32 channels/48 kHz, plus
   headroom. Stop and finalize. After the live rehearsal, open the session in
   **Library → Recordings**, remix in headphones, export stereo, and listen in
   another player. Verify that switching back to Live restores the service mix.
5. Before first live use, run the fault checks and the eight-hour soak in
   **PRODUCTION_CHECKLIST.md**. The optional `scripts/soak.sh` in this kit
   samples both native and WebView processes without installing anything.

Save **48 kHz → Report → Copy report** with your testing notes and the
**BUILD_INFO.txt** from this kit. The [operator guide](OPERATOR_GUIDE.md)
explains the device readings and how to trace a quiet channel.

Keep the existing path primary until the final OBS recording,
raw tracks, monitor isolation, reconnection and soak all pass on the actual
system. If a check fails, keep the app logs, soak CSV and a short test capture;
those identify which part of the chain needs work.
