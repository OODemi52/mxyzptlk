import { QuickActions } from "./features/console/components/quick-actions";
import { useEngineSync } from "./features/engine/hooks/use-engine-sync";
import { useEngineStore } from "./features/engine/stores/engine-store";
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
  const engineSync = useEngineSync();
  const routingSync = useRoutingSync();
  const linkingSync = useLinkingSync();
  const muteGroupsSync = useMuteGroupsSync();
  useAudioDeviceWatcher();
  const engineReady = useEngineStore((store) => store.state !== null);
  const routingReady = useRoutingStore((store) => store.snapshot !== null);
  const linkingReady = useLinkingStore((store) => store.snapshot !== null);
  const muteGroupsReady = useMuteGroupsStore((store) => store.snapshot !== null);
  const coreReady = engineReady && routingReady && linkingReady && muteGroupsReady;
  const coreError =
    engineSync.error ?? routingSync.error ?? linkingSync.error ?? muteGroupsSync.error;

  if (coreError && !coreReady) {
    return (
      <div className="grid min-h-screen place-items-center bg-canvas px-6 text-ink">
        <div className="max-w-xl space-y-3 text-center">
          <div className="text-lg font-semibold">Backend unavailable.</div>
          <p className="text-sm text-ink-muted">
            We couldn’t connect to the audio engine. This usually means the app is running in a
            browser tab instead of the desktop app.
          </p>
        </div>
      </div>
    );
  }

  if (
    engineSync.isLoading ||
    routingSync.isLoading ||
    linkingSync.isLoading ||
    muteGroupsSync.isLoading ||
    !coreReady
  ) {
    return (
      <div className="grid min-h-screen place-items-center text-[1.1rem] text-ink-muted">
        Booting audio engine...
      </div>
    );
  }

  return (
    <main className="h-full min-h-0 w-full select-none overflow-hidden bg-transparent font-display text-ink">
      <header className="mixer-status" data-tauri-drag-region>
        <div id="mixer-notices" className="mixer-notices">
          <CommandFailureNotice />
          <RecoveryNotice isReady={coreReady} />
          <AudioHealthNotice />
        </div>
        <RecordingIndicator />
        <PlaybackIndicator />
        <QuickActions />
      </header>
      <div className="mixer-workspace">
        <section className="flex min-h-0 min-w-0 gap-1.5 overflow-hidden">
          <FaderBank />
          <div className="grid h-full w-20 shrink-0 grid-cols-1 items-stretch">
            <MasterStrip />
          </div>
        </section>
        <div className="mixer-workbench">
          <Console />
          <Inspector />
        </div>
      </div>
    </main>
  );
}
