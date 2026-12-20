import { LedButton } from "@/components/ui/button/led-button";
import { useEngineStore } from "@/features/engine/stores/engine-store";
import { useMuteGroupsStore } from "@/features/mute-groups/stores/mute-groups-store";

function MemberGrid({
  title,
  total,
  values,
  prefix,
  onToggle,
}: {
  title: string;
  total: number;
  values: boolean[];
  prefix: string;
  onToggle: (index: number, next: boolean) => void;
}) {
  return (
    <div className="membership">
      <div className="screen-caption">{title}</div>
      <div className="grid flex-1 grid-cols-8 gap-1">
        {Array.from({ length: total }, (_, index) => {
          const active = values[index] ?? false;
          return (
            <LedButton
              key={`${prefix}-${index}`}
              isToggle
              isLit={active}
              led="red"
              size="sm"
              className="h-full w-full px-0"
              aria-label={`${prefix} ${index + 1}`}
              onPress={() => onToggle(index, !active)}
            >
              {index + 1}
            </LedButton>
          );
        })}
      </div>
    </div>
  );
}

export function ConsoleMuteGroups() {
  const groups = useMuteGroupsStore((store) => store.snapshot?.groups ?? []);
  const selectedGroupIndex = useMuteGroupsStore((store) => store.selectedGroupIndex);
  const setSelectedGroupIndex = useMuteGroupsStore((store) => store.setSelectedGroupIndex);
  const setGroupName = useMuteGroupsStore((store) => store.setGroupName);

  const setChannelMember = useMuteGroupsStore((store) => store.setChannelMember);
  const setBusMember = useMuteGroupsStore((store) => store.setBusMember);

  const channelCount = useEngineStore((store) => store.state?.configuration.channel_count ?? 0);
  const busCount = useEngineStore((store) => store.state?.configuration.bus_count ?? 0);

  const selectedGroup = groups[selectedGroupIndex] ?? null;

  if (groups.length === 0 || !selectedGroup) {
    return (
      <div className="flex h-full items-center justify-center text-sm uppercase tracking-[0.3em] text-ink-muted">
        Mute Groups
      </div>
    );
  }

  return (
    <div className="group-editor">
      <div className="grid grid-cols-4 gap-1">
        {groups.map((group, index) => (
          <button
            key={index}
            type="button"
            aria-pressed={selectedGroupIndex === index}
            title={group.name}
            onClick={() => setSelectedGroupIndex(index)}
          >
            <span className={group.active ? "text-red-300" : "text-ink-muted"}>
              {index + 1}
            </span>
            <span className="truncate">{group.name}</span>
          </button>
        ))}
      </div>
      <label className="flex items-center gap-3">
        <span className="screen-caption">Group name</span>
        <input
          value={selectedGroup.name}
          className="min-w-0 flex-1 rounded border border-zinc-700 bg-black/40 px-2 py-1 text-xs"
          onChange={(e) => setGroupName(selectedGroupIndex, e.target.value)}
        />
      </label>
      <MemberGrid
        title="Channels"
        total={channelCount}
        values={selectedGroup.channels}
        prefix="Channel"
        onToggle={(index, next) => setChannelMember(selectedGroupIndex, index, next)}
      />
      <MemberGrid
        title="Buses"
        total={busCount}
        values={selectedGroup.buses}
        prefix="Bus"
        onToggle={(index, next) => setBusMember(selectedGroupIndex, index, next)}
      />
    </div>
  );
}
