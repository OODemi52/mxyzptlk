type SwitchProps = {
  label: string;
  enabled: boolean;
  onChange: (enabled: boolean) => void;
  showLabel?: boolean;
  disabled?: boolean;
};
export function ProcessorSwitch({
  label,
  enabled,
  onChange,
  showLabel = false,
  disabled = false,
}: SwitchProps) {
  return (
    <button
      type="button"
      role="switch"
      aria-checked={enabled}
      disabled={disabled}
      aria-label={showLabel ? label : label + " processing"}
      title={(enabled ? (showLabel ? "Disable " : "Bypass ") : "Enable ") + label}
      className="processor-switch"
      data-labeled={showLabel}
      onClick={() => onChange(!enabled)}
    >
      <i aria-hidden="true" />
      {showLabel ? label : enabled ? "On" : "Bypass"}
    </button>
  );
}
