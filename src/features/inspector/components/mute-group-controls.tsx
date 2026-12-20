import { LedButton } from "@/components/ui/button/led-button";
import { useMuteGroupsStore } from "@/features/mute-groups/stores/mute-groups-store";

export function MuteGroupControls() {
  const index = useMuteGroupsStore((store) => store.selectedGroupIndex);
  const group = useMuteGroupsStore((store) => store.snapshot?.groups[index]);

  if (!group) {
    return <p className="text-[0.75rem] text-ink-muted">Select a mute group in the console.</p>;
  }

  return (
    <div className="control-deck text-center">
      <div className="truncate text-sm font-semibold">{group.name}</div>
      <p className="text-[0.75rem] text-ink">
        {group.channels.filter(Boolean).length} channels · {group.buses.filter(Boolean).length}{" "}
        buses
      </p>
      <LedButton
        isToggle
        isLit={group.active}
        led="red"
        size="sm"
        className="mx-auto h-9 w-48 px-3 text-[0.55rem] font-semibold uppercase tracking-[0.2em]"
        onPress={() => useMuteGroupsStore.getState().setGroupActive(index, !group.active)}
      >
        {group.active ? "Release group" : "Mute group"}
      </LedButton>
      <p className="text-[0.65rem] text-ink-muted">
        Change membership in the console. A strip stays muted if another active group or its own
        mute still applies.
      </p>
    </div>
  );
}
