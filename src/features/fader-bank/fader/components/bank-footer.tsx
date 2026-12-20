import { LevelBar } from "@/features/console/home/components/level-bar";
import { useEngineStore } from "@/features/engine/stores/engine-store";
import { MuteGroupQuickPanel } from "@/features/mute-groups/components/mute-group-quick-panel";
import { useSendOnFader } from "@/features/routing/hooks/use-send-on-fader";
import { getResolvedSelectionIdentity } from "@/features/routing/strip-identity";
import { useRoutingStore } from "@/features/routing/stores/routing-store";
import { useSelectionStore } from "@/features/selection/stores/selection-store";
import { useFaderBankStore } from "../../stores/fader-bank-store";
import "./bank.css";

const silent = { peak: 0, rms: 0 };

function ProgramMeter() {
  const levels = useEngineStore((s) => s.signal?.levels.master);
  return (
    <div
      className="bank-program"
      data-meter-kind="master"
      tabIndex={0}
      aria-haspopup="menu"
      aria-label="Main LR output levels"
    >
      <LevelBar label="Main L" reading={levels?.left ?? silent} />
      <LevelBar label="Main R" reading={levels?.right ?? silent} />
    </div>
  );
}

export function BankFooter() {
  const target = useSelectionStore((s) => s.selectedTarget);
  const routing = useRoutingStore((s) => s.snapshot);
  const identity = getResolvedSelectionIdentity(routing, target);
  const send = useSendOnFader();
  const layer = useFaderBankStore((s) => s.bankLayer);
  const sending = send.active && (layer === "channel") === (send.mode === "bus-target");
  return (
    <section className="bank-footer" aria-label="Bank overview">
      <button
        type="button"
        className="bank-selection"
        data-sends={sending}
        onClick={() => useFaderBankStore.getState().setExpanded(false)}
        title="Inspect the selected strip"
      >
        <span>
          {sending ? (layer === "channel" ? "Sends to " : "Sends from ") : "Selected · "}
          {identity.secondaryLabel}
        </span>
        <strong className="truncate">{identity.name}</strong>
      </button>
      <MuteGroupQuickPanel />
      <ProgramMeter />
    </section>
  );
}
