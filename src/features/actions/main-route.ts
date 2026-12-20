import { reviewChange } from "@/components/ui/actions/menu";
import { names, slots } from "@/features/effects/rack";
import { useEngineStore } from "@/features/engine/stores/engine-store";
import { getFixedPairPartner } from "@/features/linking/pairs";
import { useLinkingStore } from "@/features/linking/stores/linking-store";
import { useRoutingStore } from "@/features/routing/stores/routing-store";
import type { StripTarget } from "@/features/routing/types";
import { acknowledge } from "@/features/status/feedback";
import { areWritesPaused } from "@/services/latest-write";
import { stripTitle } from "./navigation";

function inspectRoute({ kind, index }: StripTarget) {
  const routing = useRoutingStore.getState().snapshot;
  const links = useLinkingStore.getState().snapshot;
  const state = useEngineStore.getState().state;
  if (!routing || !links || !state) return null;
  const routes = kind === "bus" ? routing.buses : routing.channel_routes;
  const route = routes[index];
  if (!route) return null;
  const linked = (kind === "bus" ? links.buses : links.channels)[index];
  const partner = linked ? getFixedPairPartner(index, routes.length) : null;
  const affected =
    kind === "bus"
      ? slots.filter((slot) => {
          const fx = state[slot];
          return fx.enabled && (fx.bus_index === index || fx.bus_index === partner);
        })
      : [];
  return { route, partner, affected };
}

// All three Main LR switches share one review. The callback must still act
// on the exact pair and active returns the operator saw before accepting.
export async function requestMainRoute(target: StripTarget, next: boolean) {
  const current = inspectRoute(target);
  if (!current || current.route.to_master === next || areWritesPaused()) return;
  const { route, partner, affected } = current;
  const { kind, index } = target;
  if (partner !== null || affected.length) {
    const prefix = kind === "bus" ? "Bus " : "CH ";
    const pair =
      partner === null
        ? ""
        : "This affects " + prefix + (index + 1) + " and linked " + prefix + (partner + 1) + ".";
    const returns = affected.map((slot) => {
      if (slot === "reverb")
        return next
          ? "Reverb will stay active alongside the direct bus audio."
          : "The reverb return will stay active.";
      return names[slot] + (next ? " will be bypassed." : " will return to the mix.");
    });
    if (
      !(await reviewChange({
        title: next ? "Route directly to Main LR?" : "Remove the direct Main LR route?",
        detail: stripTitle(target),
        message: [pair, ...returns].filter(Boolean).join(" "),
        accept: "Change route",
      }))
    )
      return;
    const now = inspectRoute(target);
    if (
      !now ||
      now.route !== route ||
      now.partner !== partner ||
      now.affected.join() !== affected.join() ||
      areWritesPaused()
    ) {
      acknowledge("Routing changed. Check Main LR and try again.");
      return;
    }
  }
  const routes = useRoutingStore.getState();
  if (kind === "channel") routes.setRouteToMaster(index, next);
  else routes.setBusToMaster(index, next);
}
