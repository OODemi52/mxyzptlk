import { useAudioIoState } from "../hooks/use-audio-io-state";
import { AppSelect } from "@/components/ui/app-select";
import { Button } from "@heroui/react";
import { useOutputDeviceStore } from "@/features/audio-devices/stores/output-device-store";

export function OutputDeviceSelect() {
  const monitorId = useAudioIoState().data?.selected_monitor_device_id;
  const devices = useOutputDeviceStore((store) => store.devices);
  const selectedDeviceId = useOutputDeviceStore((store) => store.selectedDeviceId);
  const selectedDeviceAvailable = useOutputDeviceStore(
    (store) => store.selectedDeviceAvailable,
  );
  const selectDevice = useOutputDeviceStore((store) => store.selectDevice);
  const selectedDeviceName = useOutputDeviceStore((store) => store.selectedDeviceName);
  const clearDevice = useOutputDeviceStore((store) => store.clearDevice);
  const isChanging = useOutputDeviceStore((store) => store.isChanging);
  const error = useOutputDeviceStore((store) => store.error);

  const hasDevices = devices.length > 0;
  const isDisconnected = selectedDeviceId !== null && !selectedDeviceAvailable;

  return (
    <div className="rounded-lg bg-white/4 px-3 py-2 text-sm text-ink">
      <div className="flex flex-wrap items-center gap-2">
        <span className="text-[0.65rem] uppercase tracking-[0.09em] text-ink-muted">
          Program Output
        </span>
        <AppSelect
          ariaLabel="Program output device"
          value={selectedDeviceAvailable ? selectedDeviceId : null}
          options={devices.map((device) => ({
            id: device.id,
            label: device.id === monitorId ? device.name + " · Monitor" : device.name,
            isDisabled: device.id === monitorId,
            textValue: device.name,
          }))}
          isDisabled={!hasDevices || isChanging}
          placeholder={
            isDisconnected
              ? selectedDeviceName
                ? `Disconnected (${selectedDeviceName})`
                : "Disconnected"
              : hasDevices
                ? "Select device"
                : "No devices"
          }
          onChange={(next) => {
            if (next !== null) {
              void selectDevice(next);
            }
          }}
          compact
          className="min-w-0 flex-1"
        />
        <Button
          size="sm"
          variant="outline"
          isDisabled={selectedDeviceId === null || isChanging}
          onPress={() => {
            if (
              window.confirm(
                "Disarm Program Output? Program and monitor audio will stop.",
              )
            ) {
              void clearDevice();
            }
          }}
        >
          Disarm
        </Button>
        {isDisconnected ? (
          <span className="text-[0.6rem] font-semibold uppercase tracking-[0.09em] text-red-300">
            Disconnected
          </span>
        ) : null}
      </div>
      {error ? <p className="mt-1 text-xs text-red-300">{error}</p> : null}
    </div>
  );
}
