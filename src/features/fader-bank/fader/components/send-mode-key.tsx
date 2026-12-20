import { menuRef } from "@/components/ui/actions/menu";
import { stripMenu } from "@/features/actions/strip-menu";
import { useSendOnFader } from "@/features/routing/hooks/use-send-on-fader";
import { exitSends } from "@/features/routing/sends-on-faders";
import { useRoutingStore } from "@/features/routing/stores/routing-store";
import { getResolvedSelectionIdentity } from "@/features/routing/strip-identity";
import { useSelectionStore } from "@/features/selection/stores/selection-store";

export function SendModeKey() {
  const { active } = useSendOnFader();
  const target = useSelectionStore((s) => s.selectedTarget);
  const name = useRoutingStore(({ snapshot }) =>
    active ? getResolvedSelectionIdentity(snapshot, target).name : "",
  );
  if (!active || target.kind === "master") return null;
  const bus = target.kind === "bus";
  const direction = bus ? "to" : "from";
  const strip = (bus ? "Bus " : "CH ") + (target.index + 1);
  return (
    <button
      type="button"
      className="send-mode-key"
      onClick={exitSends}
      ref={menuRef(() => stripMenu(target))}
      aria-label={"Exit sends " + direction + " " + strip}
      title={"Sends " + direction + " " + strip + " · " + name + ". Click for normal faders."}
      data-help="sendsOnFader"
    >
      <span>
        Sends
        <br />
        {direction}
      </span>
      <strong>{strip}</strong>
      <span>Exit</span>
    </button>
  );
}
