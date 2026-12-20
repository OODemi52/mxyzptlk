import type { ReactNode } from "react";
import type { Icon } from "@phosphor-icons/react";
import { create } from "zustand";
import {
  areWritesPaused,
  isMixChanging,
  mixRevision,
  subscribeMixChanges,
} from "@/services/latest-write";

export type MenuAction = {
  label: string;
  description?: string;
  icon?: Icon;
  disabled?: boolean;
  checked?: boolean;
  divider?: boolean;
  run: () => void;
};

export type ActionMenu = {
  title: string;
  detail?: string;
  items: MenuAction[];
  valid?: () => boolean;
};

export type MenuRequest = {
  target: Element;
  clientX?: number;
  clientY?: number;
};

type MenuBuilder = (request: MenuRequest) => ActionMenu | null;
const owners = new WeakMap<Element, MenuBuilder>();

// The closest registered control owns the event, e.g. a send fader on a strip.
// React 19 cleans up callback refs on both replacement and unmount.
export function menuRef(build: MenuBuilder) {
  return (node: Element | null) => {
    if (!node) return;
    owners.set(node, build);
    return () => {
      owners.delete(node);
    };
  };
}

export function findOwner(element: Element) {
  for (let node: Element | null = element; node; node = node.parentElement) {
    const build = owners.get(node);
    if (build) return { node, build };
  }
  return null;
}

export type OpenMenu = ActionMenu & {
  anchor: Element;
  x: number;
  y: number;
  revision: number;
  restore: HTMLElement | null;
};

type Review = {
  title: string;
  detail?: string;
  message: string;
  accept: string;
};
type Prompt = Review & { finish: (accepted: boolean) => void };
type Overlays = { menu: OpenMenu | null; dialog: ReactNode; prompt: Prompt | null };
export const useOverlays = create<Overlays>(() => ({ menu: null, dialog: null, prompt: null }));

// WKWebView's host decides whether JavaScript confirm dialogs appear. Keep the
// review in the desk, including when a numeric editor is already open below it.
export function reviewChange(review: Review): Promise<boolean> {
  if (isMixChanging() || useOverlays.getState().prompt) return Promise.resolve(false);
  closeMenu();
  const revision = mixRevision();
  return new Promise((resolve) => {
    const finish = (accepted: boolean) => {
      if (useOverlays.getState().prompt?.finish !== finish) return;
      unsubscribe();
      useOverlays.setState({ prompt: null });
      resolve(accepted && !isMixChanging() && revision === mixRevision());
    };
    const unsubscribe = subscribeMixChanges(() => finish(false));
    useOverlays.setState({ prompt: { ...review, finish } });
  });
}

export function openMenu(spec: ActionMenu, anchor: Element, clientX?: number, clientY?: number) {
  const { dialog, prompt } = useOverlays.getState();
  if (areWritesPaused() || dialog || prompt || !spec.items.length) return;
  const rect = anchor.getBoundingClientRect();
  const focusable = 'button:not([disabled]), input:not([disabled]), [tabindex="0"]';
  const restore =
    anchor.closest<HTMLElement>(focusable) ?? anchor.querySelector<HTMLElement>(focusable);
  useOverlays.setState({
    menu: {
      ...spec,
      anchor,
      restore,
      revision: mixRevision(),
      x: clientX ?? rect.left,
      y: clientY ?? rect.bottom + 5,
    },
  });
}

export function closeMenu(restoreFocus = true) {
  const { menu } = useOverlays.getState();
  if (!menu) return;
  useOverlays.setState({ menu: null });
  if (restoreFocus && menu.restore?.isConnected) menu.restore.focus({ preventScroll: true });
}

export function showDialog(dialog: ReactNode) {
  useOverlays.getState().prompt?.finish(false);
  closeMenu();
  useOverlays.setState({ dialog });
}

export function closeDialog() {
  useOverlays.getState().prompt?.finish(false);
  useOverlays.setState({ dialog: null });
}
