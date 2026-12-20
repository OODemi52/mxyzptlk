import { useState } from "react";
import { DotsThreeIcon } from "@phosphor-icons/react/dist/ssr";

import { ActionDialog } from "@/components/ui/actions/action-dialog";
import { closeDialog, openMenu, type ActionMenu } from "@/components/ui/actions/menu";
import { areWritesPaused, mixRevision } from "@/services/latest-write";
import "./library-actions.css";

export function LibraryConfirmation({
  title,
  detail,
  action,
  valid,
  onConfirm,
}: {
  title: string;
  detail: string;
  action: string;
  valid: () => boolean;
  onConfirm: () => void;
}) {
  const [revision] = useState(mixRevision);
  const [expired, setExpired] = useState(false);

  const confirm = () => {
    if (revision !== mixRevision() || areWritesPaused() || !valid()) {
      setExpired(true);
      return;
    }
    closeDialog();
    onConfirm();
  };

  return (
    <ActionDialog title={title}>
      <p>{detail}</p>
      {expired && <p role="alert">The mix or selection changed. Review it and try again.</p>}
      <footer>
        <button type="button" data-initial-focus onClick={closeDialog}>
          Cancel
        </button>
        <button type="button" className="primary" disabled={expired} onClick={confirm}>
          {action}
        </button>
      </footer>
    </ActionDialog>
  );
}

export function LibraryMenuButton({
  name,
  disabled,
  build,
}: {
  name: string;
  disabled: boolean;
  build: () => ActionMenu;
}) {
  return (
    <button
      type="button"
      className="library-menu-key"
      title="More actions · Shift F10"
      aria-label={`${name} actions`}
      aria-haspopup="menu"
      disabled={disabled}
      onClick={(event) => openMenu(build(), event.currentTarget)}
    >
      <DotsThreeIcon size={18} weight="bold" aria-hidden="true" />
    </button>
  );
}
