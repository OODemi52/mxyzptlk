import { useState } from "react";
import { Modal } from "@heroui/react";

import type { StripTarget } from "@/features/routing/types";
import type { LabelTab } from "../strip-labels";
import { StripLabelEditor } from "./strip-label-editor";

export function QuickLabelEditor({
  target,
  initialTab = "color",
  onClose,
}: {
  target: StripTarget;
  initialTab?: LabelTab;
  onClose: () => void;
}) {
  const [tab, setTab] = useState(initialTab);
  const [saving, setSaving] = useState(false);
  const strip = target.kind === "channel" ? "channel" : "bus";

  return (
    <Modal.Backdrop
      className="label-backdrop"
      isOpen
      isDismissable={!saving}
      isKeyboardDismissDisabled={saving}
      onOpenChange={(open) => {
        if (!open) onClose();
      }}
    >
      <Modal.Container placement="center">
        <Modal.Dialog
          aria-label={`Edit ${strip} ${target.index + 1} label`}
          className="label-dialog"
        >
          <StripLabelEditor
            key={`${target.kind}:${target.index}`}
            target={target}
            tab={tab}
            onTabChange={setTab}
            dialog={{ saving, setSaving, onClose }}
          />
        </Modal.Dialog>
      </Modal.Container>
    </Modal.Backdrop>
  );
}
