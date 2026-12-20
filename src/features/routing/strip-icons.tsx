import type { ComponentType } from "react";
import type { IconProps } from "@phosphor-icons/react";
import {
  BluetoothIcon,
  BookOpenIcon,
  BroadcastIcon,
  ChurchIcon,
  DeviceMobileIcon,
  DeviceTabletIcon,
  DiscIcon,
  EarIcon,
  FadersIcon,
  HandsClappingIcon,
  HandsPrayingIcon,
  HeadphonesIcon,
  HeadsetIcon,
  GuitarIcon,
  LaptopIcon,
  MagicWandIcon,
  MapPinIcon,
  MegaphoneIcon,
  MetronomeIcon,
  MicrophoneIcon,
  MicrophoneStageIcon,
  MonitorIcon,
  MusicNoteIcon,
  MusicNotesIcon,
  PianoKeysIcon,
  PlayCircleIcon,
  PlugIcon,
  PlusCircleIcon,
  ProjectorScreenIcon,
  RadioIcon,
  RecordIcon,
  RepeatIcon,
  SlidersHorizontalIcon,
  SpeakerHighIcon,
  SpeakerHifiIcon,
  StackIcon,
  StarIcon,
  UsbIcon,
  UserSoundIcon,
  UsersIcon,
  UsersThreeIcon,
  VideoCameraIcon,
  WaveSawtoothIcon,
  WaveSineIcon,
  WaveformIcon,
  WavesIcon,
} from "@phosphor-icons/react/dist/ssr";

import type { StripIcon } from "./types";

export { getStripIconLabel, STRIP_ICON_ORDER } from "./strip-icon-catalog";

// Small line symbols for stage equipment not covered by Phosphor. The
// 24-unit view box keeps the drum and instrument silhouettes legible at 17px.
const GLYPHS: Record<Exclude<StripIcon, "None">, ComponentType<IconProps> | string> = {
  Microphone: MicrophoneIcon,
  Handheld: MicrophoneStageIcon,
  Wireless:
    "M8 7a4 4 0 1 1 8 0 4 4 0 0 1-8 0ZM10 11l1 10h2l1-10M5 3a8 8 0 0 0 0 8M19 3a8 8 0 0 1 0 8",
  Lapel: "M8 6a4 4 0 1 1 8 0v4H8ZM6 10h12M8 10v7h8v-7M12 17v5M10 13h4",
  Headset: HeadsetIcon,
  Lead: StarIcon,
  Backing: UsersIcon,
  Choir: UsersThreeIcon,
  Speech: UserSoundIcon,
  Lectern: "M3 9h18l-2 4H5ZM7 13l1 8h8l1-8M5 21h14M17 9V5l-4-2M11 2l2 1",
  Reading: BookOpenIcon,
  Prayer: HandsPrayingIcon,

  Guitar: GuitarIcon,
  Acoustic:
    "M7 10C4 10 2 12 2 15a7 7 0 0 0 7 7c3 0 5-2 5-5 4-1 4-5 1-8s-7-3-8 1ZM11 13 21 3M19 3l2 2M6 15l3 3M9 13a2 2 0 1 0 4 0 2 2 0 1 0-4 0",
  Bass: "M10 11 18 3l4-1-1 4-9 7m5-8-2-2m4 6 2 2M10 10C7 6 7 11 4 12c-5 2 2 13 7 9 3-3 3-6 6-6-3-2-5 1-5-2M6 15l3 3",
  PianoKeys: PianoKeysIcon,
  Grand: "M3 12V4l15-2v2c0 5-7 4-7 8M3 12h18v5H3ZM6 17v5m12-5v5M8 12v2m4-2v2m4-2v2",
  Organ: "M3 17V3h4v14M10 17V8h4v9M17 17V3h4v14M2 17h20v4H2ZM5 7v1m14-1v1",
  Synth: WaveSawtoothIcon,
  Strings:
    "M12 15 20 3M18 3l3 2M11 8c-5-3-7 1-5 4 1 2 0 3-2 4-3 3 4 8 7 5 1-3 2-3 4-3 4 0 4-5-1-7M7 14l5 4M2 3l20 16",
  Trumpet: "M2 9h12l7-5v14l-7-5H5a3 3 0 0 0 0 6h5a3 3 0 0 0 3-3v-3M2 7v4m4-6v8m4-8v8m4-8v8",
  Sax: "M7 4h3q5 0 5 5v7a5 5 0 0 1-10 0v-1l-3-5 7-1-1 6q0 3 3 2V9q0-2-2-2H7ZM15 11h2m-2 3h2",
  Amp: "M3 6h18v15H3ZM8 6V3h8v3M3 11h18M7 8v.5m4-.5v.5M7 18l3-4m1 4 3-4m1 4 2-3",
  MusicNote: MusicNoteIcon,

  DrumKit:
    "M7 16a5 5 0 1 0 10 0 5 5 0 1 0-10 0M7 21l2-2m8 2-2-2M7 5h10v6H7ZM12 5v5M2 4h3M3.5 4v13M19 4h3m-1.5 0v13M2 11h3m14 0h3",
  Kick: "M4 11a8 8 0 1 0 16 0 8 8 0 1 0-16 0M6 16l-3 5m15-5 3 5M12 21v-9m-1 0h2V9h-2ZM10 21h4",
  Snare: "M3 9h18v6H3ZM7 9v6m10-6v6M5 2l11 7M19 2 8 9M12 15v4m-4 3 4-3 4 3",
  RackTom: "M6 3 21 8l-3 10-15-5ZM5 6l15 5M9 8l-2 6m9-4-2 6M11 16v5",
  FloorTom: "M4 4h16v13H4ZM4 7h16M5 17 3 22m16-5 2 5m-9-5v4M8 9v5m8-5v5",
  HiHat: "M4 7l8-2 8 2ZM4 10l8 2 8-2ZM12 2v19M7 22l5-4 5 4",
  Cymbal: "M3 12 10 7l1-2 3-1 2 1 5-1ZM12 9v10m-5 3 5-4 5 4",
  Overhead: "M3 2v6l4 4 3-3-4-4H3m18-3v6l-4 4-3-3 4-4h3M4 17q8-6 16 0M8 21q4-4 8 0",
  Shaker: "M11 7q5-8 10-3 4 5-5 10-3 2-6-1t1-6ZM11 14l-7 8-2-2 7-8M13 5l6 6m-9-3 6 6",
  Conga: "M5 3h14M5 6h14c0 8-3 9-3 15H8c0-6-3-7-3-15ZM8 7l4 6 4-6M8 18h8",
  Claps: HandsClappingIcon,
  Click: MetronomeIcon,

  Computer: MonitorIcon,
  Laptop: LaptopIcon,
  Phone: DeviceMobileIcon,
  Tablet: DeviceTabletIcon,
  VideoCamera: VideoCameraIcon,
  Slides: ProjectorScreenIcon,
  Tracks: MusicNotesIcon,
  Playback: PlayCircleIcon,
  Disc: DiscIcon,
  Radio: RadioIcon,
  Bluetooth: BluetoothIcon,
  Usb: UsbIcon,

  Headphones: HeadphonesIcon,
  Speaker: SpeakerHighIcon,
  InEar: EarIcon,
  Wedge: "M2 15 13 6h6l3 12H2ZM13 6l3 12M5 18v2m14-2v2M7 14l4-3",
  Pa: SpeakerHifiIcon,
  Sub: "M3 3h18v18H3ZM6 12a6 6 0 1 0 12 0 6 6 0 1 0-12 0M11 12a1 1 0 1 0 2 0 1 1 0 1 0-2 0",
  Audience:
    "M8 8a4 4 0 1 0 8 0 4 4 0 1 0-8 0M4 21a8 7 0 0 1 16 0M4 6a3 3 0 0 0 0 6m16-6a3 3 0 0 1 0 6M2 17l2-2m18 2-2-2",
  Talkback: MegaphoneIcon,
  Recording: RecordIcon,
  Broadcast: BroadcastIcon,
  Church: ChurchIcon,
  Zone: MapPinIcon,

  Waveform: WaveformIcon,
  Console: FadersIcon,
  Effect: MagicWandIcon,
  Reverb: WavesIcon,
  Delay: RepeatIcon,
  Chorus: "M2 8q5-8 10 0t10 0M2 16q5-8 10 0t10 0",
  Equalizer: SlidersHorizontalIcon,
  Aux: PlugIcon,
  Stereo: "M2 12a7 7 0 1 0 14 0 7 7 0 1 0-14 0M8 12a7 7 0 1 0 14 0 7 7 0 1 0-14 0",
  Group: StackIcon,
  Spare: PlusCircleIcon,
  Oscillator: WaveSineIcon,
};

export function StripIconGlyph({
  icon,
  size = 13,
  className,
}: {
  icon: StripIcon;
  size?: number;
  className?: string;
}) {
  if (icon === "None") return null;

  const Glyph = GLYPHS[icon] ?? DiscIcon;
  if (typeof Glyph === "string") {
    return (
      <svg
        aria-hidden="true"
        width={size}
        height={size}
        className={className}
        viewBox="0 0 24 24"
        fill="none"
        stroke="currentColor"
        strokeWidth="2.1"
        strokeLinecap="round"
        strokeLinejoin="round"
      >
        <path d={Glyph} />
      </svg>
    );
  }
  return <Glyph aria-hidden="true" size={size} weight="fill" className={className} />;
}
