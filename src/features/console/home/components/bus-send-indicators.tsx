import { sendMenu } from "@/features/actions/send-menu";
import { menuRef } from "@/components/ui/actions/menu";
import { useRoutingStore } from "@/features/routing/stores/routing-store";
import { useConsoleStore } from "@/features/console/stores/console-store";
import { formatSendLevel } from "@/features/routing/send-level";

export function BusSendIndicators({ channelIndex }: { channelIndex: number }) {
  const snapshot = useRoutingStore((store) => store.snapshot);
  const route = snapshot?.channel_routes[channelIndex];
  return (
    <div className="send-overview screen-block">
      <span className="screen-caption">Sends</span>
      {snapshot?.buses.map((bus) => {
        const send = route?.sends[bus.id];
        const name = `${bus.name} · ${send?.enabled ? formatSendLevel(send.level) : "Muted"}`;
        return (
          <button
            ref={menuRef(() => sendMenu(channelIndex, bus.id))}
            data-help="send"
            key={bus.id}
            type="button"
            title={name}
            aria-label={`Edit send to ${name}`}
            data-active={send?.enabled}
            onClick={() =>
              useConsoleStore.setState({ activeHomeTab: "sends", sendPeerIndex: bus.id })
            }
          >
            <span>{bus.id + 1}</span>
            <i
              style={{
                height: `${Math.min(1, (send?.level ?? 0) / (bus.max_send_gain || 1)) * 100}%`,
              }}
            />
          </button>
        );
      })}
    </div>
  );
}
