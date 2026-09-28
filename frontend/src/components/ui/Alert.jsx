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

/** Quiet grey hint for business rules shown in place. One per card at most. */
export function Note({ children }) {
  return (
    <div className="ot-note">
      <Icon name="info" size={14} />
      <span>{children}</span>
    </div>
  );
}
