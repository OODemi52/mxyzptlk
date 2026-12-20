import { AppSelect } from "@/components/ui/app-select";
import { Button } from "@heroui/react";
import { useInputDeviceStore } from "@/features/audio-devices/stores/input-device-store";

export function InputDeviceSelect() {
  const devices = useInputDeviceStore((store) => store.devices);
  const selectedDeviceId = useInputDeviceStore((store) => store.selectedDeviceId);
  const selectedDeviceAvailable = useInputDeviceStore((store) => store.selectedDeviceAvailable);
  const selectDevice = useInputDeviceStore((store) => store.selectDevice);
  const selectedDeviceName = useInputDeviceStore((store) => store.selectedDeviceName);
  const isChanging = useInputDeviceStore((store) => store.isChanging);
  const error = useInputDeviceStore((store) => store.error);
  const clearDevice = useInputDeviceStore((store) => store.clearDevice);

  const hasDevices = devices.length > 0;
  const isDisconnected = selectedDeviceId !== null && !selectedDeviceAvailable;

  return (
    <div className="rounded-lg bg-white/4 px-3 py-2 text-sm text-ink">
      <div className="flex items-center gap-2">
        <span className="text-[0.65rem] uppercase tracking-[0.09em] text-ink-muted">
          Audio Source
        </span>
        <AppSelect
          ariaLabel="Input device"
          value={selectedDeviceAvailable ? selectedDeviceId : null}
          options={devices.map((device) => ({
            id: device.id,
            label: device.name,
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
                "Disarm mixer input? Incoming audio will stop until an input device is selected again.",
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
