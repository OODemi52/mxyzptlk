import { LedButton } from "@/components/ui/button/led-button";
import { useMuteGroupsStore } from "../stores/mute-groups-store";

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
            physical
            isToggle
            isLit={group.active}
            led="red"
            size="sm"
            aria-label={`Mute group ${index + 1}, ${group.name}`}
            className="h-10 min-w-0 uppercase"
            onPress={() => setGroupActive(index, !group.active)}
          >
            <span className="truncate px-1" title={group.name}>
              {group.name}
            </span>
          </LedButton>
        ))}
      </div>
    </div>
  );
}
