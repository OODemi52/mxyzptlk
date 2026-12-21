import { useStartupProgress } from "./features/recovery/hooks/use-startup-progress";
import { ActionFeedback } from "./features/status/components/action-feedback";
import { MixSyncNotice } from "./features/status/components/mix-sync-notice";
import { ControlTips } from "./features/help/control-tips";
import { ActionOverlays } from "./components/ui/actions/action-menu";
import { useMixerMenus } from "./features/actions/use-mixer-menus";
import { QuickActions } from "./features/console/components/quick-actions";
import { useEngineSync } from "./features/engine/hooks/use-engine-sync";
import { useEngineStore } from "./features/engine/stores/engine-store";
import { useFaderBankStore } from "./features/fader-bank/stores/fader-bank-store";
import { BankFooter } from "./features/fader-bank/fader/components/bank-footer";
import { FaderBank } from "./features/fader-bank/fader/components/fader-bank";
import { MasterStrip } from "./features/fader-bank/master/components/master-strip";
import { useLinkingSync } from "./features/linking/hooks/use-linking-sync";
import { useMuteGroupsSync } from "./features/mute-groups/hooks/use-mute-groups-sync";
import { useRoutingSync } from "./features/routing/hooks/use-routing-sync";
import { Console } from "./features/console/components/console";
import { Inspector } from "./features/inspector/components/inspector";
import { useRoutingStore } from "./features/routing/stores/routing-store";
import { useLinkingStore } from "./features/linking/stores/linking-store";
import { useMuteGroupsStore } from "./features/mute-groups/stores/mute-groups-store";
import { RecoveryNotice } from "./features/recovery/components/recovery-notice";
import { AudioHealthNotice } from "./features/audio-devices/components/audio-health-notice";
import { CommandFailureNotice } from "./features/status/components/command-failure-notice";
import { useAudioDeviceWatcher } from "./features/audio-devices/hooks/use-audio-device-watcher";
import { RecordingIndicator } from "./features/recording/components/recording-indicator";
import { PlaybackIndicator } from "./features/recording/components/playback-indicator";

export default function App() {
  const expanded = useFaderBankStore((store) => store.expanded);
  const engineSync = useEngineSync();
  const routingSync = useRoutingSync();
  const linkingSync = useLinkingSync();
  const muteGroupsSync = useMuteGroupsSync();
  useAudioDeviceWatcher();
  useMixerMenus();
  const engineReady = useEngineStore((store) => store.state !== null);
  const routingReady = useRoutingStore((store) => store.snapshot !== null);
  const linkingReady = useLinkingStore((store) => store.snapshot !== null);
  const muteGroupsReady = useMuteGroupsStore((store) => store.snapshot !== null);
  const coreReady = engineReady && routingReady && linkingReady && muteGroupsReady;
  const coreError =
    engineSync.error ?? routingSync.error ?? linkingSync.error ?? muteGroupsSync.error;

  useStartupProgress(engineReady, routingReady, linkingReady, muteGroupsReady, Boolean(coreError));
  if (!coreReady) return null;

  return (
    <main className="h-full min-h-0 w-full select-none overflow-hidden bg-transparent font-display text-ink">
      <ActionOverlays />
      <ControlTips />
      <header
        className="mixer-status"
        data-tauri-drag-region
        onClickCapture={(event) => {
          if (!expanded || !(event.target instanceof Element)) return;
          const button = event.target.closest("button");
          if (button && !button.closest("[data-keep-bank]")) {
            useFaderBankStore.getState().setExpanded(false);
          }
        }}
      >
        <div id="mixer-notices" className="mixer-notices">
          <MixSyncNotice />
          <CommandFailureNotice />
          <RecoveryNotice isReady={coreReady} />
          <AudioHealthNotice />
          <ActionFeedback />
        </div>
        <RecordingIndicator />
        <PlaybackIndicator />
        <QuickActions />
      </header>
      <div className="mixer-workspace" data-expanded={expanded}>
        <section className="flex min-h-0 min-w-0 gap-1.5 overflow-hidden">
          <FaderBank />
          <div className="grid h-full w-20 shrink-0 grid-cols-1 items-stretch">
            <MasterStrip />
          </div>
        </section>
        {expanded ? (
          <BankFooter />
        ) : (
          <div className="mixer-workbench">
            <Console />
            <Inspector />
          </div>
        )}
      </div>
    </main>
  );
}
