import { menuRef } from "@/components/ui/actions/menu";
import { LedButton } from "@/components/ui/button/led-button";
import { useEngineStore } from "@/features/engine/stores/engine-store";
import { groupMenu, groupName, memberMenu } from "@/features/mute-groups/group-menu";
import { useMuteGroupsStore } from "@/features/mute-groups/stores/mute-groups-store";
import type { MuteGroupSnapshot } from "@/features/mute-groups/types";
import { useRoutingStore } from "@/features/routing/stores/routing-store";
import "./console-mute-groups.css";

function MemberGrid({
  kind,
  group,
  groupIndex,
  total,
  onToggle,
}: {
  kind: "channel" | "bus";
  group: MuteGroupSnapshot;
  groupIndex: number;
  total: number;
  onToggle: (index: number, next: boolean) => void;
}) {
  const channels = kind === "channel";
  const strips = useRoutingStore((state) =>
    channels ? state.snapshot?.channel_routes : state.snapshot?.buses,
  );
  const values = channels ? group.channels : group.buses;
  return (
    <div className="membership">
      <div className="screen-caption">{channels ? "Channels" : "Buses"}</div>
      <div className="grid min-h-0 flex-1 auto-rows-fr grid-cols-8 gap-1">
        {Array.from({ length: total }, (_, index) => {
          const active = values[index] ?? false;
          const label = `${channels ? "Channel" : "Bus"} ${index + 1}`;
          const name = strips?.[index]?.name.trim();
          const customName = name !== label && name !== `Ch ${index + 1}` ? name : null;
          return (
            <LedButton
              key={index}
              ref={menuRef(() => memberMenu(groupIndex, group, { kind, index }))}
              isToggle
              isLit={active}
              led="red"
              size="sm"
              className="h-full min-h-0 w-full min-w-0 p-0"
              aria-label={label}
              title={customName ?? undefined}
              onPress={() => onToggle(index, !active)}
            >
              <span className="group-member" title={customName ?? label}>
                {index + 1}
                {customName && <small>{customName}</small>}
              </span>
            </LedButton>
          );
        })}
      </div>
    </div>
  );
}

export function ConsoleMuteGroups() {
  const groups = useMuteGroupsStore((store) => store.snapshot?.groups);
  const selectedGroupIndex = useMuteGroupsStore((store) => store.selectedGroupIndex);
  const setSelectedGroupIndex = useMuteGroupsStore((store) => store.setSelectedGroupIndex);
  const setGroupName = useMuteGroupsStore((store) => store.setGroupName);

  const setChannelMember = useMuteGroupsStore((store) => store.setChannelMember);
  const setBusMember = useMuteGroupsStore((store) => store.setBusMember);

  const channelCount = useEngineStore((store) => store.state?.configuration.channel_count ?? 0);
  const busCount = useEngineStore((store) => store.state?.configuration.bus_count ?? 0);

  const selectedGroup = groups?.[selectedGroupIndex];

  if (!groups || !selectedGroup) {
    return (
      <div className="flex h-full items-center justify-center text-sm uppercase tracking-[0.3em] text-ink-muted">
        Mute Groups
      </div>
    );
  }

  return (
    <div className="group-editor grid-cols-1">
      <div className="group-select grid grid-cols-4 gap-1">
        {groups.map((group, index) => (
          <button
            key={index}
            ref={menuRef(() => groupMenu(index, group))}
            type="button"
            aria-pressed={selectedGroupIndex === index}
            title={groupName(group, index)}
            data-active={group.active}
            aria-description={group.active ? "Active" : "Inactive"}
            onClick={() => setSelectedGroupIndex(index)}
          >
            <span className={group.active ? "text-red-300" : "text-ink-muted"}>{index + 1}</span>
            <span className="truncate">{groupName(group, index)}</span>
          </button>
        ))}
      </div>
      <label className="flex items-center gap-2">
        <span className="grid min-h-8 content-center">
          <span className="screen-caption">Group name</span>
          {selectedGroup.active && (
            <span
              className="group-active"
              title="Editing membership changes the live mute immediately"
            >
              Active
            </span>
          )}
        </span>
        <input
          id="mute-group-name"
          aria-label="Group name"
          value={selectedGroup.name}
          placeholder={`Mute ${selectedGroupIndex + 1}`}
          className="min-w-0 flex-1 rounded border border-zinc-700 bg-black/40 px-2 py-1 text-xs"
          onChange={(e) => setGroupName(selectedGroupIndex, e.target.value)}
          onKeyDown={(event) => {
            if (event.key === "Enter" && !event.nativeEvent.isComposing) event.currentTarget.blur();
          }}
        />
      </label>
      <MemberGrid
        kind="channel"
        group={selectedGroup}
        groupIndex={selectedGroupIndex}
        total={channelCount}
        onToggle={(index, next) => setChannelMember(selectedGroupIndex, index, next)}
      />
      <MemberGrid
        kind="bus"
        group={selectedGroup}
        groupIndex={selectedGroupIndex}
        total={busCount}
        onToggle={(index, next) => setBusMember(selectedGroupIndex, index, next)}
      />
    </div>
  );
}
