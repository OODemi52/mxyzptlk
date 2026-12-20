import type { ReactNode } from "react";
import { menuRef, openMenu } from "@/components/ui/actions/menu";
import type { SelectionTarget } from "@/features/selection/stores/selection-store";
import { stripMenu } from "./strip-menu";

export function StripMenuButton({
  target,
  children,
}: {
  target: SelectionTarget;
  children: ReactNode;
}) {
  const name =
    target.kind === "master"
      ? "Main LR"
      : (target.kind === "channel" ? "Channel " : "Bus ") + (target.index + 1);
  return (
    <button
      ref={menuRef(() => stripMenu(target))}
      type="button"
      className="strip-menu-key"
      aria-haspopup="menu"
      aria-label={name + " actions"}
      title={name + " actions · Shift F10"}
      onClick={(event) => openMenu(stripMenu(target), event.currentTarget)}
    >
      {children}
    </button>
  );
}
