import { useState } from "react";
import { ActionDialog } from "@/components/ui/actions/action-dialog";
import { closeDialog } from "@/components/ui/actions/menu";
import { stripTitle } from "@/features/actions/navigation";
import { useEngineStore } from "@/features/engine/stores/engine-store";
import { useRoutingStore } from "@/features/routing/stores/routing-store";
import type { SelectionTarget } from "@/features/selection/stores/selection-store";
import { describeCommandError } from "@/features/status/stores/command-status-store";
import { setBusLinked, setChannelLinked } from "@/services/api/linking";
import { mixRevision } from "@/services/latest-write";
import { runMixTransaction } from "@/services/mix-transaction";
import { useLinkingStore } from "./stores/linking-store";
import { getFixedPairPartner } from "./pairs";

type Target = Exclude<SelectionTarget, { kind: "master" }>;

function linkState(target: Target) {
  const isChannel = target.kind === "channel";
  const engine = useEngineStore.getState().state;
  const routing = useRoutingStore.getState().snapshot;
  const links = useLinkingStore.getState().snapshot;
  if (!engine || !routing || !links) return null;
  const strips = isChannel ? engine.channels : engine.buses;
  const routes = isChannel ? routing.channel_routes : routing.buses;
  const partner = getFixedPairPartner(target.index, strips.length);
  if (partner === null) return null;
  const read = (index: number) => ({
    label: stripTitle({ kind: target.kind, index }),
    gain: strips[index].gain_db,
    muted: strips[index].muted,
    solo: strips[index].solo,
    main: routes[index].to_master,
  });
  return {
    revision: mixRevision(),
    linked: (isChannel ? links.channels : links.buses)[target.index],
    source: read(target.index),
    partner: read(partner),
  };
}

export function LinkPreview({ target }: { target: Target }) {
  const [preview] = useState(() => linkState(target));
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState("");
  if (!preview)
    return (
      <ActionDialog title="This pair is unavailable">
        <p>Select a strip with an adjacent partner.</p>
      </ActionDialog>
    );
  const { source, partner, linked } = preview;
  const apply = async () => {
    if (busy) return;
    setBusy(true);
    try {
      if (JSON.stringify(preview) !== JSON.stringify(linkState(target))) {
        throw new Error("The mix changed. Reopen the pair to review it again.");
      }
      await runMixTransaction(async () => {
        const current = linkState(target);
        if (
          !current ||
          JSON.stringify({ ...current, revision: preview.revision }) !== JSON.stringify(preview)
        )
          throw new Error("The mix changed. Reopen the pair to review it again.");
        const setLink = target.kind === "channel" ? setChannelLinked : setBusLinked;
        await setLink(target.index, !linked);
      });
      closeDialog();
    } catch (reason) {
      setBusy(false);
      setError(describeCommandError(reason));
    }
  };

  return (
    <ActionDialog
      title={linked ? "Unlink pair?" : "Link pair?"}
      detail={source.label + " → " + partner.label}
      busy={busy}
    >
      {linked ? (
        <p>Both strips keep their current settings. Future changes affect each strip separately.</p>
      ) : (
        <>
          <p>
            {partner.label} will take these settings from {source.label}. Future changes to them
            affect both strips.
          </p>
          <table className="link-review">
            <thead>
              <tr>
                <th>Shared control</th>
                <th>Current</th>
                <th>After link</th>
              </tr>
            </thead>
            <tbody>
              {(["gain", "muted", "solo", "main"] as const).map((key, index) => {
                const format = (n: number | boolean) =>
                  typeof n === "number" ? n.toFixed(1) + " dB" : n ? "On" : "Off";
                return (
                  <tr key={key} data-changed={source[key] !== partner[key]}>
                    <th>{["Fader", "Mute", "Solo", "Main LR"][index]}</th>
                    <td>{format(partner[key])}</td>
                    <td>{format(source[key])}</td>
                  </tr>
                );
              })}
            </tbody>
          </table>
          <p>
            Pan, source, processing and sends stay independent. For stereo keys, check left and
            right pan on Main.
          </p>
        </>
      )}
      {error && <p role="alert">{error}</p>}
      <footer>
        <button disabled={busy} onClick={closeDialog}>
          Cancel
        </button>
        <button className="primary" disabled={busy || !!error} onClick={() => void apply()}>
          {linked ? "Unlink pair" : "Link pair"}
        </button>
      </footer>
    </ActionDialog>
  );
}
