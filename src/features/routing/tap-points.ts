import type { SendTapPoint } from "./types";

export const SEND_TAP_POINTS: SendTapPoint[] = [
  "PreEq",
  "PostEq",
  "PreFader",
  "PostFader",
];

export function getSendTapPointLabel(tapPoint: SendTapPoint): string {
  switch (tapPoint) {
    case "PreEq":
      return "Pre EQ";
    case "PostEq":
      return "Post EQ";
    case "PreFader":
      return "Pre Fdr";
    case "PostFader":
      return "Post Fdr";
  }
}

export function getSendTapPointFullLabel(tapPoint: SendTapPoint): string {
  switch (tapPoint) {
    case "PreEq":
      return "Pre EQ";
    case "PostEq":
      return "Post EQ";
    case "PreFader":
      return "Pre Fader";
    case "PostFader":
      return "Post Fader";
  }
}
