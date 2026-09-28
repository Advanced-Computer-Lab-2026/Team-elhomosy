import cx from "./cx";
import { toneForStatus } from "../../config/statusTones";

/** Small pill for a state. tone: neutral | success | info | warning | danger | purple */
export default function Badge({ tone = "neutral", dot = true, className, children }) {
  return (
    <span className={cx("ot-badge", `ot-badge--${tone}`, className)}>
      {dot && <span className="ot-badge__dot" aria-hidden="true" />}
      {children}
    </span>
  );
}

/** Always use this for workflow statuses so each status has one colour everywhere. */
export function StatusBadge({ status }) {
  return <Badge tone={toneForStatus(status)}>{status}</Badge>;
}
