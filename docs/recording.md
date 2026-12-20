# Recording and mixing a service

[Back to the mixer](../README.md)

## Record and remix

1. In Setup, select the X32's 32-channel input, program output, and separate
   headphone monitor. Raw recording needs only the input. Playback also needs a
   running program output because that device clocks the engine.
2. Open **Recorder** in the title bar, name the service, and choose **Record inputs**. The default
   recording folder is shown there. An absolute path to an existing folder can
   target another drive. A missing drive blocks capture instead of sending it
   elsewhere. Budget about 22 GB/hour for 32 channels at 48 kHz.
3. Stop and wait for finalization. Library → Recordings lists sessions. Use
   **Recover** for interrupted captures before remixing. Recovery cannot invent
   missing audio. Back up the entire session folder, including its audio files.
4. Choosing **Remix** disconnects live input. Playback opens
   paused and monitor-only. Sending playback to the program requires an explicit
   action. Use **Mixer** or **Effects** to adjust the same channel processing and
   sends while playback continues. **Recorder** holds transport and A/B loop controls.
5. **Save remix** stores settings separately from the original capture. Stereo
   export uses a frozen copy of the current mix, includes an effect tail, and
   writes a new folder under the session's `exports` folder. Original tracks are
   never overwritten. **Return to live** restores the original live mix/input.

Capture files are mono 32-bit float WAVs at the input device's sample rate,
split at most hourly (or sooner for WAV size limits). Every track shares the same
timeline. A disk/input fault stops recording with a visible error while leaving
live mixing independent. Every track keeps the same timeline.
The files contain what the X32 sends, so upstream clipping/processing cannot be
undone. Exports are stereo float WAVs, split only if the WAV size limit requires it.

## Effects and profiles

In Effects, choose an unused bus for each return. **Prepare bus** removes its direct
Main LR route and retains existing sends. Use post-fader sends to follow channel
levels. Set the return in the inspector and enable each effect individually.
Delay and chorus load bypassed in profiles made before they were available.
Changing a preset preserves routing, bypass and return level.

Library → Profiles stores reusable mixes. Export/import transfers saved profiles
without device selections or solos. Import adds a new profile and does not recall
it or overwrite a name already in the library.

## If the mixer starts in recovery

The mixer can reopen saved devices after it restores the last session. A backup
or older setup may predate a mute or routing change, so recovery leaves Input,
Program and Monitor off. If no usable mix remains, Main and Monitor also start
muted.

1. Choose **Review profiles** to open Library → Profiles. Recall a known mix
   if needed. Check the input patch, Main routes, levels and mutes before
   selecting any devices.
2. Keep the downstream level low. In Setup, select the intended input,
   Program and separate headphone output again. Verify the signal in
   headphones before bringing up the live feed.
3. If a mix is missing, keep the devices off. Quit the app and copy every
   `state-v1.json*` file from
   `~/Library/Application Support/com.mxyzptlk.mixer/` to a safe folder
   before further attempts. The `.bak` file holds the previous save when
   available. Files ending in `.corrupt-…` preserve rejected settings for
   inspection. Older installs may also have a copy in `com.mxyzptlk.app`
   beside that folder. Keep these originals intact. Use a previously exported
   profile with Library → Profiles → Import if you have one.
