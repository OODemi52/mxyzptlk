import { XIcon, WarningCircleIcon } from "@phosphor-icons/react/dist/ssr";
import { useCommandStatusStore } from "../stores/command-status-store";

export function CommandFailureNotice() {
  const message = useCommandStatusStore((store) => store.message);
  const dismiss = useCommandStatusStore((store) => store.dismiss);
  if (!message) return null;
  return (
    <div role="alert" className="notice failure">
      <WarningCircleIcon size={15} weight="fill" />
      <span className="truncate" title={message}>
        {message}
      </span>
      <button type="button" aria-label="Dismiss operation error" onClick={dismiss}>
        <XIcon size={13} />
      </button>
    </div>
  );
}
