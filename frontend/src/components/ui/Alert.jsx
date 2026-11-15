import Icon from "./Icon";

const ICONS = { info: "info", success: "checkCircle", warning: "clock", danger: "alert" };

/**
 * Coloured message the user must notice. Place it right above what it is about.
 * danger: blocking errors · success: confirmations · warning: deadlines · info: context
 */
export default function Alert({ tone = "info", title, icon, children }) {
  return (
    <div className={`ot-alert ot-alert--${tone}`} role={tone === "danger" ? "alert" : "status"}>
      <Icon name={icon ?? ICONS[tone]} size={16} />
      <div className="ot-alert__body">
        {title && <span>{title}</span>}
        {children && <span className={title ? "ot-alert__desc" : undefined}>{children}</span>}
      </div>
    </div>
  );
}

/**
 * A quiet one-line hint in muted text, right under what it explains (no box, no icon).
 * Only when it prevents a mistake or explains why something is blocked; most pages need none
 * (see .claude/skills/guc-ui). Something the user MUST notice is an <Alert>, not a Note.
 */
export function Note({ children }) {
  return <div className="ot-note">{children}</div>;
}
