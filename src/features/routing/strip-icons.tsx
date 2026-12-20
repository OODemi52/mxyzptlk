import type { ComponentType } from "react";
import type { IconProps } from "@phosphor-icons/react";
import {
  DiscIcon,
  GuitarIcon,
  HeadphonesIcon,
  MicrophoneIcon,
  MusicNoteIcon,
  PianoKeysIcon,
  RadioIcon,
  SpeakerHighIcon,
  VideoCameraIcon,
  WaveformIcon,
} from "@phosphor-icons/react/dist/ssr";

import type { StripIcon } from "./types";

type IconComponent = ComponentType<IconProps>;

const ICON_COMPONENTS: Record<Exclude<StripIcon, "None">, IconComponent> = {
  Microphone: MicrophoneIcon,
  MusicNote: MusicNoteIcon,
  Guitar: GuitarIcon,
  PianoKeys: PianoKeysIcon,
  Headphones: HeadphonesIcon,
  Speaker: SpeakerHighIcon,
  Radio: RadioIcon,
  VideoCamera: VideoCameraIcon,
  Waveform: WaveformIcon,
};

export const STRIP_ICON_ORDER: StripIcon[] = [
  "None",
  "Microphone",
  "MusicNote",
  "Guitar",
  "PianoKeys",
  "Headphones",
  "Speaker",
  "Radio",
  "VideoCamera",
  "Waveform",
];

export function getStripIconLabel(icon: StripIcon): string {
  switch (icon) {
    case "None":
      return "None";
    case "MusicNote":
      return "Music";
    case "PianoKeys":
      return "Keys";
    case "VideoCamera":
      return "Video";
    default:
      return icon;
  }
}

export function StripIconGlyph({
  icon,
  size = 13,
  className,
}: {
  icon: StripIcon;
  size?: number;
  className?: string;
}) {
  if (icon === "None") {
    return null;
  }

  const IconComponent = ICON_COMPONENTS[icon] ?? DiscIcon;
  return <IconComponent size={size} weight="fill" className={className} />;
}
