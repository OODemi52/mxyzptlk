# Sunday headset demo

Keep the current service feed on air. Use the iMac as an independent listening station. The goal is to hear an X32 channel change in the app and play back a short recording that demonstrates the change.

## Listen on one headset

1. Connect the wired USB-A headset to the iMac. Start with the headphone volume low. Keep the X32 USB cable connected.
2. Open **Setup → Input**, select the X32 card and check that the input is running. Confirm the expected channel count and identify the correct microphone in the meters. Leave the headset microphone out of the mixer.
3. In **Setup → Output**, disarm Monitor Output if the headset is already assigned there. Select the USB headset as **Program Output**. Leave **Monitor Output** disarmed. Confirm Program is running. No analog cable or additional interface is needed for this test.
4. Listen to a known source with Main LR and the channel unmuted and routed. Raise the headset volume gradually. Use the headset volume for listening level. The master fader changes the mix itself.
5. Solo, PFL/AFL and the Monitor knob belong to a separate monitor device. They will not change what you hear on Program. If the headset offers only a mono output, the app folds the stereo mix to mono. Check left and right separately on a stereo device later. Check the device format in [Audio MIDI Setup](https://support.apple.com/guide/audio-midi-setup/set-up-audio-devices-ams59f301fda/mac).
6. Click **48 kHz** and choose **Mark now** once Program is stable. Run a song and speech. Check **Since mark** for new interruptions. **Report → Copy report** saves a text snapshot to your clipboard for testing notes.

If the mix seems quiet, compare **Home → Config** before trim, **Home** before
and after the fader, then **Meters → I/O** at Program. If Program already has
good level, check the Mac and headset volume before raising the master.
See [Trace a quiet signal](OPERATOR_GUIDE.md#trace-a-quiet-signal).

## Make a one-minute proof recording

On macOS 13 or newer with OBS 30 or newer, add **macOS Audio Capture** in a separate, local OBS scene and choose just Mxyzptlk. Keep Monitor Output disarmed in the mixer so OBS captures only program audio. Mute other OBS sources, including desktop audio and microphones. Leave OBS audio monitoring off to avoid a delayed duplicate. Use **Start Recording** and keep streaming off. See the [OBS macOS capture guide](https://obsproject.com/kb/macos-desktop-audio-capture-guide).

- **0–15 seconds** · Have someone speak into an identified mic. Say the channel number.
- **15–30 seconds** · Lower its fader, restore it, mute briefly, then unmute.
- **30–45 seconds** · Solo a different channel and clear Solo. The recorded mix should stay the same.
- **45–60 seconds** · If an unused bus is available, demonstrate a short vocal reverb and bypass it. Otherwise repeat the fader check with an instrument.

Stop recording and listen to the saved file. If you hear an unaffected second copy of the mic, check for a duplicate OBS source. If the app input keeps reporting new dropped frames or the audio breaks up, log the time and repeat the test before relying on this path.

**Recorder → Record inputs** captures the incoming tracks before mixer processing. It is useful for rehearsing a remix later. It will not capture these live fader moves.

## Test the Dell with the split cable

The church Scarlett has two inputs and the regular feed uses both. Leave that feed connected for the headset demo. Schedule the cable test off air when both inputs can be switched together, or use the HDMI route below to keep the regular feed connected.

Photograph the current cabling, input modes and gain settings before a changeover. Mute the path and turn the levels down before changing cables. After the test, restore both original inputs and verify a local recording with the normal setup.

1. Check the cable. The 3.5 mm stereo TRS plug typically has two insulating rings. Each ¼-inch mono TS plug has one. Connect the small plug to the iMac headphone output and the left and right plugs to separate line inputs. See [Focusrite's wiring diagram](https://support.focusrite.com/hc/en-gb/articles/115003835145-Connecting-TVs-Consoles-or-other-devices-to-your-interface).
2. Start with the iMac headphone volume and both input gains low. Select **Line** on each input and turn **Inst** off. In **Setup → Output**, assign the iMac headphone jack to **Program Output** and the wired USB headset to **Monitor Output**. Send macOS alerts elsewhere. The title bar headset menu can take the current system default once. Check the displayed destination before switching.
3. In a local OBS test, select the stereo pair and keep the existing service source out of the recording. Gradually raise the iMac output, matching left and right gain and leaving room for loud passages. If the signal buzzes, try a shorter cable or the HDMI route. If peaks distort, turn down the source and recheck the input gains.
4. Pan a test channel left and right, restore center, then Solo another channel. Listen back for separate left and right, clean peaks, a quiet pause, and no change in the recording during Solo. The USB headset should follow Solo.

Two identical channels are dual mono. The headphone cable carries separate left and right signals, so any panning in the app will survive when both inputs are captured in stereo. Keep **Mono** off for the stereo source in OBS. Sending the regular feed into input 1 and the app into input 2 would place a different mix in each ear. Summing the two paths can also cause phase cancellation if their timing differs.

For a first mix, center speech, lead vocal, bass and kick. Try two different backing singers 20–30% left and right. If the keyboard sends a true stereo pair, start with its L/R channels panned to their respective sides. A single mono keyboard feed can sit near center. Listen in mono and on one earbud before deciding how wide to go.

## Test the Dell through HDMI

When a spare input and a rehearsal window are available, send the iMac's HDMI output to the ATEM. Choose HDMI as Program Output first, then choose the USB headset as Monitor Output. In ATEM Software Control, select **On** for that HDMI audio channel so switching cameras keeps it audible. Use the ATEM USB feed for a local OBS recording on the Dell. Keep the Scarlett and ATEM versions of the mix separate. Follow the [ATEM audio controls](https://documents.blackmagicdesign.com/UserManuals/ATEM_Mini_Manual.pdf) for your model.

In this configuration Solo should change the headset while the Dell recording stays unchanged. Check stereo identification, lip sync and switching back to the usual feed. Use the full [production checklist](PRODUCTION_CHECKLIST.md) before any live cutover.

## Try the effects

Choose an unused, unlinked bus for each effect. Defaults are Bus 16 for reverb, 15 for delay and 14 for chorus. Check the routes first. Bus numbers alone do not establish availability.

1. Select a return in **Effects**. If **Prepare bus** appears, check the name before confirming. The action removes that bus's direct path to Main LR and keeps existing channel sends. Bypassing the effect does not restore the direct route.
2. Set a quiet return. Use **Sends on faders** to feed the bus and **Exit sends** to return to normal levels. Use **Home → Sends** to check that each intended send is enabled and set to Post Fader. Keep spoken mics out of delay and chorus.
3. Check bus mute, mute groups and the feed meter. Turn the return on and raise the return gradually. The graph illustrates the settings. The meter measures the post-fader bus feeding the effect.
4. Start with **Vocals** for singing, **Slapback** for a single repeat or **Wide keys** for subtle stereo movement. Tap twice, 50–1000 ms apart, to set delay time. Presets preserve bus, return level and bypass. Changing the bus bypasses that return.
5. Bypass any unused effects and save a named rehearsal profile. Keep the previous profile available.
