import {
  HeadphonesIcon,
  SpeakerHighIcon,
  GearSixIcon,
  SlidersHorizontalIcon,
} from "@phosphor-icons/react/dist/ssr";
import { type ActionMenu } from "@/components/ui/actions/menu";
import { useConsoleStore } from "@/features/console/stores/console-store";
import { useFaderBankStore } from "@/features/fader-bank/stores/fader-bank-store";
import { useAudioIoState } from "../hooks/use-audio-io-state";
import { isProgramOutputRunning } from "../audio-state";
import { useOutputDeviceStore } from "../stores/output-device-store";
import { useMonitorDeviceStore } from "../stores/monitor-device-store";

export function useMonitorPicker() {
  const { data } = useAudioIoState();
  const devices = useOutputDeviceStore((s) => s.devices);
  const changing = useOutputDeviceStore((s) => s.isChanging);
  const { busy, change } = useMonitorDeviceStore();
  const current = data?.selected_monitor_device_id;
  const active = devices.find((d) => d.id === current);
  const label = busy ? "Switching…" : !current ? "Monitor" : (active?.name ?? "Disconnected");
  const build = (): ActionMenu => {
    const program = data?.selected_output_device_id;
    const name = devices.find((d) => d.id === program)?.name;
    const ready = isProgramOutputRunning(data);
    const system = devices.find((d) => d.is_default);
    const disabled = busy || changing || !ready;
    return {
      title: "Monitor output",
      detail: ready
        ? `Program stays on ${name ?? "its assigned output"}. Choose a separate device for headphones and solo.`
        : "Start Program first. A second device lets you monitor privately.",
      items: [
        ...devices.map((device) => ({
          label: device.name,
          icon: device.id === program ? SpeakerHighIcon : HeadphonesIcon,
          description: [
            device.id === program && "Program",
            device.is_default && "System default",
            device.id === current &&
              (data?.monitor_status === "running" ? "Listening" : "Retry monitor"),
          ]
            .filter(Boolean)
            .join(" · "),
          disabled:
            disabled ||
            device.id === program ||
            (device.id === current && data?.monitor_status === "running" && !data.monitor_error),
          checked: device.id === current,
          run: () => {
            if (data) void change(data, device.id);
          },
        })),
        {
          label: "Use system default now",
          icon: SlidersHorizontalIcon,
          divider: true,
          description: !system
            ? "No default output"
            : system.id === program
              ? "In use by Program"
              : system.name + " · Once only",
          disabled: disabled || !system || system.id === program || system.id === current,
          run: () => {
            if (system && data) void change(data, system.id, true);
          },
        },
        {
          label: "Open output settings",
          icon: GearSixIcon,
          run: () => {
            useFaderBankStore.getState().setExpanded(false);
            useConsoleStore.setState({
              activeTab: "setup",
              activeMode: null,
              activeSetupTab: "output",
            });
          },
        },
      ],
    };
  };
  return {
    label,
    build,
    current,
    running: data?.monitor_status === "running" && !data.monitor_error,
  };
}
