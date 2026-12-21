# Mxyzptlk operator guide

For the first rehearsal, keep the current feed on air and use the [headset demo](HEADSET_DEMO.md). Check the receiving computer’s local recording before considering a changeover.

## Find a control

| What you want to do | Where to go |
| --- | --- |
| Get back to the selected strip | Press **Home** on the console to return to the overview. Press **Select** on a different strip to inspect it. |
| Work across more channels | **16 faders** or **Shift+F**. The bank shows inputs 1–16, 17–32 or all 16 buses, plus Main LR. **Console** or **Shift+F** brings the detail panels back. |
| Rename or recolor a strip | Right-click its name plate. Choose **Rename or change color** or **Choose icon**, preview and **Save**. For several strips, open **Setup → Labels**. Names keep their case. |
| Learn a control | Hover over an underlined knob name in the Inspector. For help on demand, point at a control or focus it and press **?** or **F1**. **Esc** closes the tip. |
| Enter an exact value | Click the number under a fader or knob. Try `-4.5 dB`, `2.4k` for frequency, or `25L` and `C` for pan. **Enter** applies, **Esc** cancels. Clicking away cancels an inline edit. |
| Find more actions | Right-click, Control-click, or focus a control and press **Shift+F10**. Use the arrows or type a label to find an item. **Esc** closes the menu. Text fields keep their editing menu. |
| Check an input or bus | **Meters**. Point at a column or use arrow keys. Right-click to inspect that source or clear the grid’s peak holds. |
| Find what muted a mic | Check strip mute, the group indication and **Mute Grp**. Right-click a group for its members. A group can keep a manually unmuted strip silent. |
| Copy a setting | **Utility** follows the current processor, effect, strip or input patch. Read the target and proposed changes before applying. |
| Record inputs or reach playback controls | **Recorder** in the title bar. **Library → Recordings** opens completed sessions. |

## Start a soundcheck

1. Start with low listening levels and the downstream feed isolated. A valid last session may reopen its selected devices. Check **Profiles** and the Main mute before connecting the service feed.
2. Choose the X32 card in **Setup → Input**. Check the channel count and identify a known source in **Meters → I/O**. These input peaks are before the app’s patch and trim. If the card mapping already works, leave it in place.
3. Choose **Open output settings** from the headphone menu or use **Setup → Output**. For a single USB headset, use it as **Program** and leave **Monitor** off. With separate destinations, send Program to the stream feed and Monitor to the headset. Program clocks the mix. A Monitor on its own waits silently.
4. Click **48 kHz** in the title bar and check all paths. Stereo uses channels 1 and 2. Extra device channels stay silent. **Mono sum** means the device gets the average of left and right. The meters show each side before that sum and the Mac’s volume control.
5. When audio settles, choose **Mark now**. Mix a loud song and a quiet speaker. Check **Since mark** and **History**, listen for gaps, and compare with the receiving computer’s recording.
6. Open **Report** and choose **Copy report** to paste the readings into your own notes. If prompted, press **⌘C**. The report freezes the latest check when opened. Use **Refresh snapshot** to update it. It includes timestamps in UTC, rates, counters and recent events. It excludes audio, names and device identifiers. Record the Mac model, macOS version and actual connections alongside it.

**Buffer** shows how much audio is waiting in the mixer, in milliseconds. The center line marks the target. **None added** means Program reads directly from the mixer. The output device still adds some delay.

**Changing headphones.** Use the headset menu in the title bar. **Use system default now** takes the displayed default once. It never follows later changes automatically. Check where a solo or private playback will go before switching. A Mac headphone jack and internal speakers can share a device identity. Test unplugging off air at low volume.

## Trace a quiet signal

| Compare | What to check |
| --- | --- |
| **Home → Config** · Pre trim and Pre fader | If both are low, check the source and what arrives over USB. Trim is digital and does not change the X32 preamp. If the signal falls between those meters, check the gate, filters and compressor. |
| **Home** · Pre fader and Post fader | Check the strip fader, strip mute and groups. A fader at 0 dB passes its input at unity. A signal at 0 dBFS is already at digital full scale. |
| **Home → Main** · Contribution and Main LR | Check the route to Main, pan, master level and limiter. Center sends a mono signal to both sides at about 3 dB less per side. That is normal. |
| **Meters → I/O** · Program and Monitor | If Program is healthy and only the headset is quiet, check the headset, its device volume, Monitor level, mute and Solo. If the app is healthy and OBS is quiet, check the sending device volume, both line inputs and the OBS source. |

Keep headroom for the loudest moments. A limiter ceiling sets a maximum and does not raise quiet speech. Match listening volume before judging a processor. Check the [cable and stereo test](HEADSET_DEMO.md) off air.

## Route, process and save

- **Routing → Input patch** stages changes inside Mxyzptlk. Select a channel and source or patch one bank. Review the changed rows and unavailable or duplicate inputs, then apply or discard. Right-clicking an input in **Meters → I/O** shows the currently applied destinations. A draft leaves those destinations unchanged.
- **Pairs** use adjacent odd/even strips. Review which side supplies the fader, mute, Solo and Main routing. Pan, processing, input assignments and individual sends stay separate. Check left and right by ear.
- **Sends on faders** switches to the opposite layer. Select a channel to adjust its feeds to buses, or a bus to adjust its incoming channels. The amber key names the target. The faders and **Send mute** now control those sends. **Exit sends** restores normal faders. Changing the selection or layer also exits.
- **Bus taps** determine what follows a mute. Pre EQ and Post EQ precede channel mute. Pre Fader includes compression and mute. Post Fader also follows the fader. Check the dry route before preparing an effects bus.
- **Effects → Rack** shows the feed, bypass, return level and wet stereo meters for Reverb, Delay and Chorus. Start with an unused bus, a quiet return and post-fader sends. Preparing a bus removes its direct Main route. Bypassing the effect leaves that route off.
- **Library → Presets** stores selected processing, effect settings or a patch on this Mac. Processing presets leave fader, mute, pan and sends in place. Effect tone presets keep the bus, bypass and return level. A patch preset opens a draft for review.
- **Library → Profiles** saves full mixes. Export a known-good profile before testing a new build. Keep the export if you go back to an older build. Older versions can lose the extra colors and icons when they save.

## When a warning appears

**If the controls fail to open**, assume that audio is still running. You can drag the window by the background. Choose **Copy details** and save the report with the iMac’s macOS and Safari versions. Try **Reload interface** once. Keep the service feed isolated until you can see and control the mix. Leave the saved profiles in place.

**Review profiles** means a saved session needed recovery. Devices stay off. If no usable mix remained, Main and Monitor also start muted. Check the mix and patch before arming devices. Preserve the original settings files before attempting recovery.

**Mix out of date** pauses edits while controls refresh. Mute Main and stop actions stay available. If a meter or device reading goes missing, audio may continue. Check the downstream feed. Reloading the interface does not restart native audio.

**Recovering** retries the selected device. After a sustained input interruption, check the Recorder. Losing input stops the take. Keep it, wait for stable input and start a new take. **Overloads** are device reports of missed deadlines. They can accompany gaps. Use **Mark now** after setup to separate new interruptions from earlier totals.

**Before going on air**, complete the [production checklist](PRODUCTION_CHECKLIST.md). Keep the previous feed ready. If anything breaks, switch the downstream source back, verify the sound and avoid summing both mixes.
