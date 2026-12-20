import type { SendTapPoint } from "@/features/routing/types";
import { ArrowsLeftRightIcon, FadersIcon, SpeakerHighIcon } from "@phosphor-icons/react/dist/ssr";
import { reviewChange, type ActionMenu } from "@/components/ui/actions/menu";
import { valueMenu } from "@/components/ui/knob/value-actions";
import { useConsoleStore } from "@/features/console/stores/console-store";
import { SEND_MIN_DB, sendLevelToDb, sendDbToLevel } from "@/features/routing/send-level";
import { SEND_TAP_POINTS, getSendTapPointFullLabel } from "@/features/routing/tap-points";
import { useRoutingStore } from "@/features/routing/stores/routing-store";
import { inspectStrip, stripTitle } from "./navigation";

export async function requestSendTap(channel: number, bus: number, tap: SendTapPoint) {
  const getSend = () => useRoutingStore.getState().snapshot?.channel_routes[channel]?.sends[bus];
  const send = getSend();
  if (!send || tap === send.tap_point) return;
  const name =
    stripTitle({ kind: "channel", index: channel }) +
    " → " +
    stripTitle({ kind: "bus", index: bus });
  const change = getSendTapPointFullLabel(send.tap_point) + " → " + getSendTapPointFullLabel(tap);
  if (
    send.enabled &&
    !(await reviewChange({
      title: "Change this active send’s tap?",
      detail: name,
      message: change + ". This can change the level or processing heard on the bus.",
      accept: "Change tap",
    }))
  )
    return;
  if (send === getSend()) useRoutingStore.getState().setSendTapPoint(channel, bus, tap);
}

export function sendMenu(channel: number, bus: number): ActionMenu {
  const { snapshot } = useRoutingStore.getState();
  const route = snapshot?.channel_routes[channel];
  const send = route?.sends[bus];
  const dest = snapshot?.buses[bus];
  if (!send || !dest) return { title: "Send unavailable", items: [] };
  const source = { kind: "channel", index: channel } as const;
  const destination = { kind: "bus", index: bus } as const;
  const name = stripTitle(source) + " → " + stripTitle(destination);
  const valid = () => {
    const current = useRoutingStore.getState().snapshot;
    return (
      current?.channel_routes[channel]?.sends[bus] === send &&
      current?.buses[bus]?.max_send_gain === dest.max_send_gain
    );
  };
  const values = valueMenu({
    id: "send",
    label: name,
    disabled: dest.max_send_gain <= 0,
    valid,
    detail: (send.enabled ? "Active" : "Muted") + " · " + getSendTapPointFullLabel(send.tap_point),
    entry: {
      min: SEND_MIN_DB,
      max: sendLevelToDb(dest.max_send_gain),
      value: sendLevelToDb(send.level),
      commit: (db) =>
        useRoutingStore
          .getState()
          .setSendLevel(channel, bus, sendDbToLevel(db, dest.max_send_gain)),
    },
  });
  return {
    ...values,
    items: [
      ...values.items,
      {
        label: "Inspect send",
        icon: FadersIcon,
        divider: true,
        run: () => {
          inspectStrip(source, "sends");
          useConsoleStore.getState().setSendPeerIndex(bus);
        },
      },
      {
        label: "Open bus " + (bus + 1),
        icon: SpeakerHighIcon,
        run: () => inspectStrip(destination),
      },
      ...SEND_TAP_POINTS.map((tap, i) => ({
        label: getSendTapPointFullLabel(tap),
        divider: i === 0,
        icon: ArrowsLeftRightIcon,
        checked: tap === send.tap_point,
        run: () => requestSendTap(channel, bus, tap),
      })),
    ],
  };
}
