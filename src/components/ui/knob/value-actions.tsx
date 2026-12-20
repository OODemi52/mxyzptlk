import { acknowledge } from "@/features/status/feedback";
import { applyValue, type ControlSpec } from "./apply-value";
import { ControlGuide, ValueEditor } from "./value-editor";
import {
  ArrowCounterClockwiseIcon,
  ClipboardTextIcon,
  CopyIcon,
  QuestionIcon,
  PencilSimpleIcon,
  ArrowsHorizontalIcon,
} from "@phosphor-icons/react/dist/ssr";
import { showDialog, type ActionMenu, type MenuAction } from "@/components/ui/actions/menu";
import { mixRevision } from "@/services/latest-write";
import { controls, formatControl, type ControlId } from "./control";

let copied: { id: ControlId; value: number } | null = null;
export function valueMenu(spec: ControlSpec): ActionMenu {
  const { id, label, entry, disabled, detail } = spec;
  const revision = mixRevision();
  const reset = spec.reset ?? controls[id].reset;
  const value = copied?.id === id ? copied.value : null;
  const canApply = (v: number | null): v is number =>
    v !== null && v >= entry.min && v <= entry.max;
  const actions: MenuAction[] = [
    {
      label: "Enter value…",
      icon: PencilSimpleIcon,
      disabled,
      run: () => showDialog(<ValueEditor spec={spec} revision={revision} />),
    },
    {
      label: "Copy value",
      icon: CopyIcon,
      run: () => {
        copied = { id, value: entry.value };
        acknowledge("Copied " + label + " · " + formatControl(entry.value, id));
      },
    },
    {
      label: canApply(value) ? "Paste " + formatControl(value, id) : "Paste value",
      icon: ClipboardTextIcon,
      disabled: disabled || !canApply(value),
      run: () => {
        if (canApply(value)) applyValue(spec, value, revision);
      },
    },
  ];
  if (id === "pan") {
    for (const v of [-100, 0, 100])
      actions.push({
        label: v === 0 ? "Center" : v < 0 ? "Hard left" : "Hard right",
        icon: ArrowsHorizontalIcon,
        divider: v === -100,
        disabled,
        run: () => applyValue(spec, v, revision),
      });
  } else if (canApply(reset)) {
    actions.push({
      label: "Reset to " + formatControl(reset, id),
      icon: ArrowCounterClockwiseIcon,
      divider: true,
      disabled: disabled || entry.value === reset,
      run: () => applyValue(spec, reset, revision),
    });
  }
  actions.push({
    label: "About " + controls[id].name + "…",
    icon: QuestionIcon,
    divider: true,
    run: () => showDialog(<ControlGuide id={id} />),
  });
  return {
    title: label,
    detail: [formatControl(entry.value, id), detail].filter(Boolean).join(" · "),
    items: actions,
    valid: spec.valid,
  };
}
