import { menuRef } from "@/components/ui/actions/menu";
import { LedButton } from "@/components/ui/button/led-button";
import { useMuteGroupsStore } from "../stores/mute-groups-store";
import { groupMenu, groupName } from "../group-menu";

export function MuteGroupQuickPanel() {
  const snapshot = useMuteGroupsStore((store) => store.snapshot);
  const setGroupActive = useMuteGroupsStore((store) => store.setGroupActive);
  const groups = snapshot?.groups ?? [];

  if (groups.length === 0) {
    return null;
  }

  return (
    <div className="mute-dock">
      <div className="screen-caption">Mute Groups</div>
      <div className="grid min-w-0 flex-1 grid-cols-8 gap-2">
        {groups.map((group, index) => (
          <LedButton
            key={`mute-group-quick-${index}`}
            ref={menuRef(() => groupMenu(index, group))}
            data-help="group"
            physical
            isToggle
            isLit={group.active}
            led="red"
            size="sm"
            aria-label={`Mute group ${index + 1}, ${groupName(group, index)}`}
            className="h-10 min-w-0"
            style={group.active ? { backgroundColor: "#d32f38", color: "#fff" } : undefined}
            onPress={() => setGroupActive(index, !group.active)}
          >
            <span
              className="line-clamp-2 min-w-0 px-1 leading-tight whitespace-normal [overflow-wrap:anywhere]"
              title={groupName(group, index)}
            >
              {groupName(group, index)}
            </span>
          </LedButton>
        ))}
      </div>
    </div>
  );
}
