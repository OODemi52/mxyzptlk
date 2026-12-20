import { eqBandMenu, processorMenu } from "@/features/actions/processing-menu";
import { menuRef } from "@/components/ui/actions/menu";
import { PowerIcon, WaveformIcon } from "@phosphor-icons/react/dist/ssr";
import { useEqUiStore } from "@/features/eq/stores/eq-ui-store";
import { useEqTarget } from "@/features/eq/hooks/use-eq-target";
import { EqPanel } from "@/features/eq/components/eq-panel";
import { BAND_LABELS, BAND_COLORS, BAND_MARKS } from "@/features/eq/constants";
import { formatHz, hasGain, hasQ } from "@/features/eq/response";
import { editBand } from "@/features/eq/edit";

export function EqPage() {
  const target = useEqTarget();
  const { selectedBandIndex, setSelectedBandIndex, analyzer, toggleAnalyzer } = useEqUiStore();
  if (!target?.bands.length) return <p>Select a channel or bus to edit EQ.</p>;
  const selected = Math.min(selectedBandIndex, target.bands.length - 1);
  const current = target.bands[selected];
  return (
    <div className="eq-page" ref={menuRef(() => processorMenu(target, "eq"))}>
      <div className="eq-readout">
        <strong style={{ color: BAND_COLORS[selected] }}>{BAND_LABELS[selected]}</strong>
        <span>{Math.round(current.frequency_hz)} Hz</span>
        {hasGain(current.band_type) && (
          <span>
            {current.gain_db > 0 ? "+" : ""}
            {current.gain_db.toFixed(1)} dB
          </span>
        )}
        {hasQ(current.band_type) && <span>Q {current.q.toFixed(2)}</span>}
        <button
          className="analyzer-key"
          aria-pressed={analyzer}
          onClick={toggleAnalyzer}
          title="Real-time analyzer · Post-compressor, pre-fader · Right scale in dBFS"
        >
          <WaveformIcon size={15} weight="bold" /> RTA <small>Pre-fader</small>
        </button>
      </div>
      <EqPanel key={target.kind + target.index} target={target} selected={selected} />
      <div className="eq-rail" role="group" aria-label="EQ bands">
        {target.bands.map((band, i) => (
          <div
            key={i}
            className="eq-band"
            ref={menuRef(() => eqBandMenu(target, i))}
            style={{ color: BAND_COLORS[i] }}
            data-selected={selected === i}
          >
            <button
              type="button"
              className="eq-band-select"
              aria-pressed={selected === i}
              onClick={() => setSelectedBandIndex(i)}
              aria-label={BAND_LABELS[i] + " · " + formatHz(band.frequency_hz)}
            >
              <span>
                <b>{BAND_MARKS[i]}</b>
                <em>{BAND_LABELS[i]}</em>
              </span>
              <strong>{formatHz(band.frequency_hz)}</strong>
            </button>
            <button
              type="button"
              className="eq-power"
              aria-label={BAND_LABELS[i] + " filter"}
              aria-pressed={band.enabled}
              title={(band.enabled ? "Bypass " : "Enable ") + BAND_LABELS[i]}
              onClick={() => {
                setSelectedBandIndex(i);
                editBand(target, i, { enabled: !band.enabled });
              }}
            >
              <PowerIcon size={15} weight="bold" />
            </button>
          </div>
        ))}
      </div>
    </div>
  );
}
