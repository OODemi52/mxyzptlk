import { useConsoleStore } from "@/features/console/stores/console-store";
import { useRoutingStore } from "@/features/routing/stores/routing-store";

export function BusInputColumn({ busIndex }: { busIndex: number }) {
  const bus = useRoutingStore((store) => store.snapshot?.buses[busIndex] ?? null);
  const sends = useRoutingStore(
    (store) =>
      store.snapshot?.channel_routes.reduce(
        (count, route) =>
          count +
          (route.sends.some((send) => send.bus === busIndex && send.enabled && send.level > 0)
            ? 1
            : 0),
        0,
      ) ?? 0,
  );

  return (
    <button
      className="screen-block screen-caption"
      type="button"
      onClick={() => useConsoleStore.getState().setActiveHomeTab("sends")}
    >
      <span>
        {bus?.bus_type} · {sends} active sends
      </span>
      <span>Main LR {bus?.to_master ? "on" : "off"} ›</span>
    </button>
  );
}
