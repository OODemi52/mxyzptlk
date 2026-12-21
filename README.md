<p align="center"><img src="./src-tauri/icons/128x128@2x.png" width="108" height="108" alt="Mxyzptlk with lime headphones"></p>
<h1 align="center">Mxyzptlk</h1>
<p align="center"><strong>A 32-channel macOS mixer for church livestreams</strong></p>
<p align="center">
  <a href="./docs/media/mxyzptlk.mp4">
    <picture>
      <source media="(prefers-reduced-motion: reduce)" srcset="./docs/media/studio.jpg">
      <source type="image/webp" srcset="./docs/media/tour.webp">
      <img src="./docs/media/tour.gif" width="100%" alt="Mxyzptlk on a desktop display. A backing vocal fader moves, the lead vocal EQ changes, then the delay rack and 32-channel meters come into view.">
    </picture>
  </a>
</p>
<p align="center">
  <a href="./docs/media/mxyzptlk.mp4">1080p video</a> &nbsp; · &nbsp;
  <a href="./docs/media/tour.gif">GIF</a> &nbsp; · &nbsp;
  <a href="#inside-the-mixer">Screenshots</a> &nbsp; · &nbsp;
  <a href="./OPERATOR_GUIDE.md">Operator guide</a> &nbsp; · &nbsp;
  <a href="./HEADSET_DEMO.md">Headset demo</a> &nbsp; · &nbsp;
  <a href="https://github.com/OODemi52/mxyzptlk/releases/latest">Download for Mac</a> &nbsp; · &nbsp;
  <a href="./MAC_INSTALL.md">First launch</a>
</p>

Drums can fill a sanctuary even when their faders are barely up. On a stream
fed by the house mix, those drums can disappear. Mxyzptlk gives a second
operator an independent mix for the people listening online.

Connect a Behringer X32's USB card to the Mac and route individual channels
to the card. Build a stereo mix for the stream, listen to a soloed mic in
headphones, and record the individual inputs for a second mix after the service.

## Inside the mixer

| [Mix](./docs/media/mix.png) | [Equalizer](./docs/media/eq.png) |
| --- | --- |
| [![Eight channel faders and the lead vocal processing overview](./docs/media/mix.png)](./docs/media/mix.png) | [![Lead vocal equalizer with a live spectrum behind the EQ curve](./docs/media/eq.png)](./docs/media/eq.png) |
| Select a channel to see its gate, dynamics, EQ and sends alongside the faders. | Drag a band over the spectrum or adjust its frequency, gain and Q below. |
| **[Effects](./docs/media/delay.png)** | **[Meters](./docs/media/meters.png)** |
| [![Stereo delay with alternating left and right echoes](./docs/media/delay.png)](./docs/media/delay.png) | [![Input peaks, gate reduction and compression for 32 channels](./docs/media/meters.png)](./docs/media/meters.png) |
| Set the delay tempo and check which bus feeds each of the three returns. | Watch all 32 inputs and inspect one channel with the pointer or arrow keys. |
| **[Dynamics](./docs/media/dynamics.png)** | **[Diagnostics](./docs/media/diagnostics.png)** |
| [![Compressor threshold and gain reduction](./docs/media/dynamics.png)](./docs/media/dynamics.png) | [![Input, program and headphone device rates and counters](./docs/media/diagnostics.png)](./docs/media/diagnostics.png) |
| Drag the threshold marker or click a control value to type a setting. | Click the sample rate to check the device rates, mark a soundcheck and copy a report. |

The screenshots show this branch. The silent tour shows an earlier console.
Both use simulated levels. The latest public download may have fewer controls.

Press **Shift+F** to mix 16 strips at a time. Right-click a strip name to
change its label, color or icon. Hover over an underlined knob name in the
Inspector or point to a control and press **?** for a tip.
For bus mixes, processing presets and a guide to tracing a quiet signal,
see the [operator guide](./OPERATOR_GUIDE.md).

## Try it at rehearsal

1. [Download the ZIP for your Mac](https://github.com/OODemi52/mxyzptlk/releases/latest)
   and follow the [first-launch instructions](./MAC_INSTALL.md) if macOS blocks the app.
2. Start with the [USB headset demo](./HEADSET_DEMO.md) and leave the service feed connected.
3. For a separate stream and headphone mix, choose different **Program Output**
   and **Monitor Output** devices. Check that Solo changes only the headphones.
4. Run the [production checklist](./PRODUCTION_CHECKLIST.md) on the intended Mac
   before putting the app on air.
5. Use the [iMac and ATEM rehearsal guide](./REHEARSAL.md) to check the complete signal path.
   The memory-growth investigation remains open until a sustained test passes on the iMac.

## Record and remix

Open **Recorder** to capture individual inputs as aligned WAV files. A 32-channel
recording at 48 kHz needs about 22 GB per hour. After the service, open **Library →
Recordings** to loop a passage, adjust the mix and export a stereo file. Starting
a remix disconnects the live input.

See [Recording and mixing a service](./docs/recording.md) for storage,
recovery, effects and saved profiles.

## Project notes

[Mac build guide](./RELEASING.md) · [Development and roadmap](./docs/development.md) ·
[Performance tests](./PERFORMANCE_NOTES.md) · [Icon artwork](./assets/ICON.md)
