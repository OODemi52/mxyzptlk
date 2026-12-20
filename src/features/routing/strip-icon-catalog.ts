// Preserve the keys across releases. The short display names fit the
// smallest console, while aliases let engineers search by stage shorthand.
const ICONS = {
  None: ["No icon", "", "off blank clear empty hide remove"],

  Microphone: ["Mic", "Voices", "microphone condenser vocal studio"],
  Handheld: ["Handheld", "Voices", "microphone mic stage vocal dynamic wired"],
  Wireless: ["Wireless", "Voices", "microphone mic handheld radio uhf rf hh"],
  Lapel: ["Lapel", "Voices", "microphone mic lavalier lav clip beltpack pastor"],
  Headset: ["Headset", "Voices", "microphone mic headset headworn earset pastor"],
  Lead: ["Lead", "Voices", "lead singer solo vocal worship"],
  Backing: ["Backing", "Voices", "vocal singers backup bgv bvs duet harmony"],
  Choir: ["Choir", "Voices", "vocal group singers ensemble chorus"],
  Speech: ["Speech", "Voices", "spoken word presenter pastor sermon announcement"],
  Lectern: ["Lectern", "Voices", "pulpit podium pastor gooseneck sermon"],
  Reading: ["Reading", "Voices", "book bible scripture word reader"],
  Prayer: ["Prayer", "Voices", "praying worship ministry"],

  Guitar: ["Guitar", "Band", "electric eg gtr lead instrument"],
  Acoustic: ["Acoustic", "Band", "guitar ag gtr strings ukulele"],
  Bass: ["Bass", "Band", "guitar electric bass di low strings"],
  PianoKeys: ["Keys", "Band", "keyboards keyboard piano electric stage midi"],
  Grand: ["Piano", "Band", "acoustic grand piano strings"],
  Organ: ["Organ", "Band", "pipes hammond b3 church"],
  Synth: ["Synth", "Band", "synthesizer pad keys arpeggiator midi"],
  Strings: ["Strings", "Band", "violin cello viola orchestral string quartet"],
  Trumpet: ["Brass", "Band", "trumpet trombone horn section wind"],
  Sax: ["Sax", "Band", "saxophone woodwinds winds horn reed"],
  Amp: ["Amp", "Band", "guitar cabinet bass amplifier di"],
  MusicNote: ["Music", "Band", "note song band instrument"],

  DrumKit: ["Drum kit", "Drums", "drums kit percussion"],
  Kick: ["Kick", "Drums", "bass drum bd in out"],
  Snare: ["Snare", "Drums", "drum sd top bottom"],
  RackTom: ["Rack tom", "Drums", "drum high mid rack tomtom"],
  FloorTom: ["Floor tom", "Drums", "drum low tomtom"],
  HiHat: ["Hi-hat", "Drums", "hi hat hihat hats hh cymbals"],
  Cymbal: ["Cymbal", "Drums", "ride crash splash china"],
  Overhead: ["Overhead", "Drums", "overheads oh pair ambience stereo"],
  Shaker: ["Shaker", "Drums", "maracas percussion"],
  Conga: ["Conga", "Drums", "bongo djembe latin percussion"],
  Claps: ["Claps", "Drums", "hand clap percussion"],
  Click: ["Click", "Drums", "click track metronome tempo beat cue"],

  Computer: ["Computer", "Media", "pc mac imac desktop display playback"],
  Laptop: ["Laptop", "Media", "notebook computer macbook playback"],
  Phone: ["Phone", "Media", "iphone mobile call playback"],
  Tablet: ["Tablet", "Media", "ipad playback"],
  VideoCamera: ["Video", "Media", "video camera film feed"],
  Slides: ["Slides", "Media", "projector presentation propresenter lyrics"],
  Tracks: ["Tracks", "Media", "backing tracks multitrack music stems"],
  Playback: ["Playback", "Media", "player song audio file mp3"],
  Disc: ["Disc", "Media", "cd dvd record vinyl dj turntable"],
  Radio: ["Radio", "Media", "tuner fm receiver"],
  Bluetooth: ["Bluetooth", "Media", "bt wireless receiver"],
  Usb: ["USB", "Media", "card computer digital xusb x32"],

  Headphones: ["Phones", "Outputs", "headphones cans monitor"],
  Speaker: ["Speaker", "Outputs", "loudspeaker volume audio"],
  InEar: ["In-ear", "Outputs", "in ear monitor iem earbuds wireless"],
  Wedge: ["Wedge", "Outputs", "floor monitor foldback stage"],
  Pa: ["PA", "Outputs", "main speaker front house mains foh lr"],
  Sub: ["Sub", "Outputs", "subwoofer low bass lfe"],
  Audience: ["Audience", "Outputs", "room crowd ambience ambient mic congregation"],
  Talkback: ["Talkback", "Outputs", "tb crew director shout cues intercom"],
  Recording: ["Record", "Outputs", "recording multitrack recorder"],
  Broadcast: ["Stream", "Outputs", "livestream streaming broadcast online web obs"],
  Church: ["Church", "Outputs", "house sanctuary auditorium worship"],
  Zone: ["Zone", "Outputs", "lobby foyer overflow room nursery"],

  Waveform: ["Wave", "Tools", "waveform signal audio"],
  Console: ["Mixer", "Tools", "mix faders console board"],
  Effect: ["Effects", "Tools", "fx return wet processor"],
  Reverb: ["Reverb", "Tools", "room hall plate ambience fx"],
  Delay: ["Delay", "Tools", "echo repeat time fx"],
  Chorus: ["Chorus", "Tools", "modulation doubler fx"],
  Equalizer: ["EQ", "Tools", "equalizer filters tone"],
  Aux: ["Aux", "Tools", "line cable jack send return patch plug"],
  Stereo: ["Stereo", "Tools", "left right linked pair lr"],
  Group: ["Group", "Tools", "group bus submix dca vca"],
  Spare: ["Spare", "Tools", "extra backup unused spare"],
  Oscillator: ["Tone", "Tools", "oscillator reference test frequency sine"],
} as const;

export type StripIcon = keyof typeof ICONS;
export const STRIP_ICON_ORDER = Object.keys(ICONS) as StripIcon[];

export function getStripIconLabel(icon: StripIcon): string {
  return ICONS[icon]?.[0] ?? "No icon";
}

export const ICON_SECTIONS = [...new Set(STRIP_ICON_ORDER.map((icon) => ICONS[icon][1]))]
  .filter(Boolean)
  .map((name) => ({
    name,
    icons: STRIP_ICON_ORDER.filter((icon) => ICONS[icon][1] === name),
  }));

const normalize = (text: string) => text.toLowerCase().replace(/[-_]/g, " ");

const SEARCH_TEXT = new Map(
  STRIP_ICON_ORDER.map((icon) => [icon, normalize(`${icon} ${ICONS[icon].join(" ")}`)]),
);

export function filterIconSections(query: string) {
  const terms = normalize(query).trim().split(/\s+/);
  if (!terms[0]) return ICON_SECTIONS;
  return ICON_SECTIONS.map(({ name, icons }) => ({
    name,
    icons: icons.filter((icon) => terms.every((term) => SEARCH_TEXT.get(icon)?.includes(term))),
  })).filter(({ icons }) => icons.length > 0);
}
