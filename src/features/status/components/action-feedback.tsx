import { CheckCircleIcon } from "@phosphor-icons/react/dist/ssr";
import { useFeedback } from "../feedback";

export function ActionFeedback() {
  const text = useFeedback((s) => s.text);
  return text ? (
    <div className="action-feedback" role="status" title={text}>
      <CheckCircleIcon size={15} weight="fill" />
      <span className="truncate">{text}</span>
    </div>
  ) : null;
}
