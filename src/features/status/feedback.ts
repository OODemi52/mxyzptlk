import { create } from "zustand";

export const useFeedback = create<{ text: string }>(() => ({ text: "" }));
let timer: number | undefined;

// Short acknowledgements live in the title bar. Device failures take priority.
export function acknowledge(text: string) {
  clearTimeout(timer);
  useFeedback.setState({ text });
  timer = window.setTimeout(() => useFeedback.setState({ text: "" }), 2700);
}
