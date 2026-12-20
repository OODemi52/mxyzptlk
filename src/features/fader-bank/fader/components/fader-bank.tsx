import { FaderBankSwitcher } from "./fader-bank-switcher";
import { ChannelStrip } from "../../channel/components/channel-strip";
import { useChannelBank } from "../../channel/hooks/use-channel-bank";
import { useBusBank } from "../../bus/hooks/use-bus-bank";
import { useFaderBankStore } from "../../stores/fader-bank-store";
import { BusStrip } from "../../bus/components/bus-strip";

export function FaderBank() {
  const bankLayer = useFaderBankStore((store) => store.bankLayer);
  const setBankLayer = useFaderBankStore((store) => store.setBankLayer);
  const {
    channelBankIndex,
    bankCount,
    bankSize,
    totalChannels,
    visibleChannelIndices,
    setChannelBankIndex,
  } = useChannelBank();
  const {
    busBankIndex,
    bankCount: busBankCount,
    bankSize: busBankSize,
    totalBuses,
    visibleBusIndices,
    setBusBankIndex,
  } = useBusBank();

  const isChannelLayer = bankLayer === "channel";

  return (
    <div className="flex h-full min-h-0 min-w-0 flex-1 items-start gap-1 overflow-hidden">
      <div className="mt-6 flex shrink-0 flex-col items-center gap-4">
        <FaderBankSwitcher
          bankCount={bankCount}
          currentBank={channelBankIndex}
          bankSize={bankSize}
          totalItems={totalChannels}
          onSelect={(index) => {
            setChannelBankIndex(index);
            if (bankLayer !== "channel") {
              setBankLayer("channel");
            }
          }}
          label="Inputs"
          prefix="CH"
          rangeLabel="Channels"
          led="green"
          isActive={isChannelLayer}
        />
        <FaderBankSwitcher
          bankCount={busBankCount}
          currentBank={busBankIndex}
          bankSize={busBankSize}
          totalItems={totalBuses}
          onSelect={(index) => {
            setBusBankIndex(index);
            if (bankLayer !== "bus") {
              setBankLayer("bus");
            }
          }}
          label="Buses"
          prefix="BUS"
          rangeLabel="Buses"
          led="cyan"
          isActive={!isChannelLayer}
        />
      </div>
      <div className="grid h-full min-w-0 flex-1 grid-cols-8 justify-items-center gap-1">
        {isChannelLayer
          ? visibleChannelIndices.map((channelIndex) => (
              <ChannelStrip
                key={`channel-${channelIndex}`}
                index={channelIndex}
              />
            ))
          : visibleBusIndices.map((busIndex) => (
              <BusStrip
                key={`bus-${busIndex}`}
                index={busIndex}
              />
            ))}
      </div>
    </div>
  );
}
