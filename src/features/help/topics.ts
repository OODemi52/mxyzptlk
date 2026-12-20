import type { ControlId } from "@/components/ui/knob/control";

type Tip = { title: string; what: string; tryIt: string };
const tip = (title: string, what: string, tryIt: string): Tip => ({ title, what, tryIt });

export const topics = {
  intro: tip(
    "Control tips",
    "Hold the pointer over a control or focus it with the keyboard to see a short guide. Tips step aside as soon as you start adjusting.",
    "Press ? for help on demand, even with tips off. Escape hides the current tip.",
  ),
  levels: tip(
    "Compare levels",
    "Pre fader is after trim, gate, EQ and compression. Post fader includes mute and the fader. The thin line marks the peak and the bar shows average energy.",
    "A big drop after the fader can come from the fader, a mute group or the strip mute. Open Config to check the original input.",
  ),
  inputMeter: tip(
    "Track down a quiet source",
    "Pre trim shows the peak of the assigned input before any processing in this app. Pre fader includes trim, gate, EQ and compression.",
    "Compare the peak markers while the same phrase plays. If only Pre fader is low, check gate and compressor reduction before adding trim.",
  ),
  trim: tip(
    "Digital input trim",
    "Changes the level coming into this strip, before the gate, EQ and compressor. The preamp on the X32 stays as set.",
    "If a mic sounds quiet, compare its input and pre-fader meters. A clipped input needs attention at the source.",
  ),
  fader: tip(
    "Fader level",
    "Sets this strip’s contribution after processing. At 0 dB the level passes through unchanged.",
    "Compare pre and post on Home. A linked pair shares fader moves. Double-click the number to type a level.",
  ),
  pan: tip(
    "Pan",
    "Center sends a mono source to both sides of Main LR, about 3 dB lower per side. Panning all the way to one side puts the full level there.",
    "Keep the lead vocal near center. Check stereo keys one side at a time, then listen in mono. Type C, 25L or 25R.",
  ),
  ceiling: tip(
    "Limiter ceiling",
    "The Main LR limiter catches sample peaks above this level. A 0 dBFS ceiling leaves no headroom.",
    "Start at −1 dB. If gain reduction stays high during loud sections, check the mix feeding the limiter.",
  ),
  monitor: tip(
    "Monitor level",
    "Sets the level on the separate monitor device, including solo listening. It leaves Program unchanged.",
    "Start low. If the headset is assigned to Program, adjust its hardware volume or choose a separate Monitor output.",
  ),
  send: tip(
    "Send level",
    "Controls how much of one channel reaches a bus. The tap selects where along the channel that signal comes from.",
    "For a vocal reverb, start low and raise the post-fader send while listening. The bottom position is silence.",
  ),
  gateThreshold: tip(
    "Gate threshold",
    "As the signal falls below this level, the expander turns it down. A higher setting closes the gate sooner.",
    "Listen to the quietest words. If their endings disappear, lower the threshold or reduce the range.",
  ),
  gateRatio: tip(
    "Expansion ratio",
    "Sets how strongly the gate reduces sounds below its threshold. A ratio near 1:1 is gentle.",
    "Try a lower ratio on a speaking mic so room sound fades naturally between phrases.",
  ),
  gateAttack: tip(
    "Gate attack",
    "Sets how quickly the gate opens when a sound arrives. A short attack preserves the start of each syllable.",
    "Listen for missing consonants. Shorten the attack if words start late.",
  ),
  gateHold: tip(
    "Gate hold",
    "Keeps the gate open briefly after the sound falls below threshold.",
    "Lengthen hold if the gate repeatedly opens and closes between words.",
  ),
  gateRelease: tip(
    "Gate release",
    "Controls how gradually the signal fades after the hold time has elapsed.",
    "Listen to the end of a sustained note. Lengthen release if the note cuts off abruptly.",
  ),
  gateRange: tip(
    "Gate range",
    "Limits how much quieter the mic can get when the gate closes. A smaller range keeps more room sound.",
    "On speech, try a moderate reduction first. Listen for an obvious jump in room noise between phrases.",
  ),
  gateDetector: tip(
    "Gate sidechain filter",
    "This high-pass filter reduces bass in the gate’s detector. The audio you hear keeps its original tone.",
    "If footfalls open a vocal mic, raise the cutoff a little and check quiet speech again.",
  ),
  compThreshold: tip(
    "Compressor threshold",
    "The compressor reduces signals above this level. Lowering it brings more of a performance under compression.",
    "Watch reduction on louder words. Listen for consistency without losing the difference between soft and loud.",
  ),
  compRatio: tip(
    "Compression ratio",
    "At 3:1, a steady signal 3 dB above the threshold comes out about 1 dB above it, before makeup gain.",
    "Use a lower ratio when a singer sounds pinned down. Compare at a similar listening level.",
  ),
  compAttack: tip(
    "Compressor attack",
    "Sets how quickly compression builds up. A longer attack lets more of the initial sound through.",
    "Shorten it if loud consonants jump out. Lengthen it if a drum loses its punch.",
  ),
  compRelease: tip(
    "Compressor release",
    "Sets how quickly gain comes back after a loud sound. A release that is too short can make background noise pump.",
    "Listen between phrases. Aim for gain to recover smoothly before the next line.",
  ),
  makeup: tip(
    "Makeup gain",
    "Adds level after compression. Too much makeup can overload the next stage or raise room noise.",
    "Match the apparent level with the compressor on and bypassed before deciding which sounds better.",
  ),
  knee: tip(
    "Compressor knee",
    "A wider knee eases compression in gradually around the threshold. A narrow knee makes the transition more abrupt.",
    "Try a softer transition on spoken word or sustained vocals.",
  ),
  compDetector: tip(
    "Compressor sidechain filter",
    "Reduces low frequencies feeding the compressor’s detector. It leaves the sound path’s frequency balance alone.",
    "If bass or plosives pull down a whole vocal, raise the cutoff and watch reduction.",
  ),
  frequency: tip(
    "EQ frequency",
    "Chooses the center of a boost or cut, or the corner frequency of a filter. Low pitches are on the left of the graph.",
    "Double-click and type 2.4k for 2,400 Hz. Check changes with the full band playing.",
  ),
  eqGain: tip(
    "EQ gain",
    "Boosts or cuts the selected frequency range. A positive gain also uses up headroom.",
    "Make a small cut first. Toggle the selected band to compare at a similar volume.",
  ),
  q: tip(
    "EQ bandwidth · Q",
    "For a bell filter, higher Q makes a narrower change. On cut filters it changes the shape around the cutoff.",
    "Try a broad curve for tone and a narrow cut for an isolated ringing sound.",
  ),
  lowCut: tip(
    "Low cut",
    "Removes frequencies below the chosen point. It can reduce handling noise, plosives and stage rumble.",
    "Raise it slowly until a voice starts to thin, then back it down.",
  ),
  highCut: tip(
    "High cut",
    "Removes frequencies above the chosen point. It can soften hiss and the bright edge of a source.",
    "Compare consonants and cymbals with the filter on and off. Keep speech clear.",
  ),
  decay: tip(
    "Reverb decay",
    "Sets how long the room sound lasts after a note ends.",
    "Try a shorter room for speech and a longer tail for sustained singing. Listen in the gaps.",
  ),
  damping: tip(
    "Reverb damping",
    "Softens high frequencies as the reverb fades. More damping makes the tail darker.",
    "Raise damping if the reverb exaggerates S sounds or cymbals.",
  ),
  time: tip(
    "Delay time",
    "The time between echoes. Short times thicken a sound and longer times create rhythmic repeats.",
    "Tap tempo twice in the console to follow the song. Check that repeats leave space for the next lyric.",
  ),
  feedback: tip(
    "Delay feedback",
    "Sends part of each echo back into the delay, increasing the number of audible repeats.",
    "Start low. Reduce feedback when echoes run into the next phrase.",
  ),
  rate: tip(
    "Chorus rate",
    "Changes the speed of pitch movement in the chorus.",
    "Try a slow rate on sustained keys and listen for a gentle change in texture.",
  ),
  depth: tip(
    "Chorus depth",
    "Controls how far the modulated delay moves. Deeper settings create a stronger pitch change.",
    "Reduce depth if a vocal or piano sounds out of tune.",
  ),
  delayWidth: tip(
    "Delay width",
    "Changes how echoes spread between the two sides of Main LR.",
    "Check both headphones and a mono reference. A narrow setting keeps repeats close to center.",
  ),
  chorusWidth: tip(
    "Chorus width",
    "Changes the stereo spread of the pitch movement.",
    "Compare in mono too. Narrow the width if the sound seems to disappear.",
  ),
  reverbReturn: tip(
    "Reverb return",
    "Sets the combined room sound from all channels feeding this reverb.",
    "If only one singer is too wet, lower that channel’s send. Lower Return when the whole room is too loud.",
  ),
  delayReturn: tip(
    "Delay return",
    "Sets the overall echo level reaching Main LR. The individual sends set how much of each instrument enters the delay.",
    "Bring it up just until the repeats are audible, then check during a quiet passage.",
  ),
  chorusReturn: tip(
    "Chorus return",
    "Sets the processed stereo chorus level in Main LR.",
    "Balance the effect against the untreated sound. Bring the return down if the pitch sounds unstable.",
  ),
  monitorMute: tip(
    "Monitor mute",
    "Silences the separate monitor output, including solo listening. Program and recordings continue.",
    "Mute before changing headphones. Lower Monitor level before listening again.",
  ),
  clearSolo: tip(
    "Clear solo",
    "Removes every solo selection at once. Headphones return to the full mix when no solo is active.",
    "The full mix can be louder than one instrument. Check the monitor level first.",
  ),
  solo: tip(
    "Solo listening",
    "Solo isolates selected sources on Monitor. The audience still hears the program mix.",
    "Assign a separate headset in Outputs. Use Clear solo to hear the mix again.",
  ),
  mute: tip(
    "Mute",
    "Silences this strip’s main contribution. A mute group can also keep it silent when its own mute is off.",
    "Check group keys and the send tap. Pre EQ and Post EQ sends are taken before the channel mute.",
  ),
  main: tip(
    "Main LR assignment",
    "Includes this strip in the stereo program. A linked partner shares changes to this assignment.",
    "Keep the feeding bus of a shared effect out of the direct mix to avoid doubling the dry signal.",
  ),
  invert: tip(
    "Invert polarity",
    "Flips the waveform upside down. This can change how two microphones on the same source add together.",
    "Compare both microphones together in mono. Keep the position that sounds clearer and fuller.",
  ),
  pfl: tip(
    "Pre-fader listen",
    "Solos before fader level and mute, on the separate monitor output.",
    "Use PFL to check a quiet or muted microphone without putting it in Program.",
  ),
  afl: tip(
    "After-fader listen",
    "Solos after fader, mute and pan, on the separate monitor output.",
    "Use AFL to hear where an instrument sits in the stereo mix.",
  ),
  sendsOnFader: tip(
    "Sends on faders",
    "Amber outlines mark send faders. Their Send mute buttons affect just that send. Solo and the top knobs still control the original strips.",
    "Check the strip number beside the banks. Click Exit or select a different strip to resume normal faders.",
  ),
  sendRoute: tip(
    "Send source and destination",
    "Each send connects one channel to one bus. Selecting a different channel or bus here only changes which send you’re inspecting.",
    "Check both names before changing the send level, mute or tap.",
  ),
  sendMute: tip(
    "Send mute",
    "Stops this channel from feeding the selected bus. The channel’s direct path to Main LR and its other sends stay unchanged.",
    "Mute a vocal’s reverb send to compare the dry voice. Unmute to restore the previous send level.",
  ),
  sendTap: tip(
    "Send tap",
    "Pre EQ is before the gate. Post EQ includes gate and EQ. Pre Fader adds compression and mute. Post Fader also follows level.",
    "Use Post Fader when an effect should track changes to the vocal level.",
  ),
  group: tip(
    "Mute group",
    "A group key mutes every assigned channel and bus together. Strips in more than one muted group stay silent until all are released.",
    "Check membership on Mute Grp before the service. A red group key means that group is muted.",
  ),
  shape: tip(
    "Filter shape",
    "A bell changes a band of frequencies. A shelf changes the range beyond its corner. A notch rejects a narrow area.",
    "Choose a bell for a local tone change or a shelf to brighten or darken a broader range.",
  ),
  source: tip(
    "Source patch",
    "Chooses which incoming audio stream feeds this channel. A channel label can differ from the actual input number.",
    "Check the input meter and patch preview before changing an assignment.",
  ),
  detector: tip(
    "Detector mode",
    "Peak responds to fast changes. RMS follows average energy and responds more smoothly.",
    "Try RMS on sustained vocals and Peak when short transients are important.",
  ),
} satisfies Record<ControlId, Tip> & Record<string, Tip>;

export type Topic = keyof typeof topics;
export const isTopic = (id: string | undefined): id is Topic =>
  !!id && Object.prototype.hasOwnProperty.call(topics, id);
