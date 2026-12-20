import { menuRef } from "@/components/ui/actions/menu";
import type { StripTarget } from "@/features/routing/types";
import { useConsoleStore } from "@/features/console/stores/console-store";
import { useFaderBankStore } from "@/features/fader-bank/stores/fader-bank-store";
import { groupMenu, groupName } from "../group-menu";
import { useMuteGroupsStore } from "../stores/mute-groups-store";

// A group mute is independent of the physical strip's own mute switch. Keep
// that switch truthful and give the operator a shortcut to the cause.
export function StripMuteReason({ target }: { target: StripTarget }) {
  const groups = useMuteGroupsStore((s) => s.snapshot?.groups);
  if (!groups) return null;
  const members = target.kind === "channel" ? "channels" : "buses";
  const active = groups.flatMap((group, index) =>
    group.active && group[members][target.index] ? [index] : [],
  );
  if (!active.length) return null;
  const index = active[0];
  const names = active.map((i) => groupName(groups[i], i));
  const title = "Muted by " + names.join(", ") + " · Inspect group " + (index + 1);
  return (
    <button
      type="button"
      className="strip-group-flag"
      data-help="group"
      ref={menuRef(() => groupMenu(index, groups[index]))}
      title={title}
      aria-label={title}
      onClick={() => {
        useMuteGroupsStore.getState().setSelectedGroupIndex(index);
        useFaderBankStore.getState().setExpanded(false);
        useConsoleStore.setState({ activeMode: "mute-groups" });
      }}
    >
      G{index + 1}
      {active.length > 1 && "+"}
    </button>
  );
}
