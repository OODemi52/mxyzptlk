import { useId, useLayoutEffect, useRef, type ReactNode } from "react";
import { XIcon } from "@phosphor-icons/react/dist/ssr";
import { closeDialog } from "./menu";

export function ActionDialog({
  title,
  detail,
  children,
  onClose = closeDialog,
  busy = false,
  alert = false,
}: {
  title: string;
  detail?: string;
  children: ReactNode;
  onClose?: () => void;
  busy?: boolean;
  alert?: boolean;
}) {
  const heading = useId();
  const ref = useRef<HTMLDialogElement>(null);
  useLayoutEffect(() => {
    const dialog = ref.current!;
    dialog.showModal();
    const field = dialog.querySelector<HTMLInputElement>("[data-initial-focus]");
    field?.focus();
    field?.select?.();
    return () => {
      dialog.close();
    };
  }, []);
  return (
    <dialog
      ref={ref}
      aria-labelledby={heading}
      className="action-dialog"
      role={alert ? "alertdialog" : undefined}
      aria-describedby={alert ? heading + "-message" : undefined}
      onCancel={(event) => {
        event.preventDefault();
        if (!busy) onClose();
      }}
    >
      <header>
        <div>
          <h2 id={heading}>{title}</h2>
          {detail && <p>{detail}</p>}
        </div>
        <button type="button" aria-label="Close" disabled={busy} onClick={onClose}>
          <XIcon size={16} />
        </button>
      </header>
      {alert ? <div id={heading + "-message"}>{children}</div> : children}
    </dialog>
  );
}
