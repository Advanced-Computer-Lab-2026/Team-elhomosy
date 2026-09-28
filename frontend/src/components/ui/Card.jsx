import Icon from "./Icon";
import cx from "./cx";

/** White rounded container (16px radius, 16px padding). Don't nest cards inside cards. */
export default function Card({ as: Component = "section", padding, className, style, children, ...rest }) {
  return (
    <Component className={cx("ot-card", className)} style={padding != null ? { padding, ...style } : style} {...rest}>
      {children}
    </Component>
  );
}

/** Card title row: teal icon tile, 15px bold title, optional small req label, actions on the right. */
export function CardHeader({ title, icon, req, action, as: Heading = "h3" }) {
  return (
    <div className="ot-cardhead">
      {icon && (
        <span className="ot-cardhead__icon">
          <Icon name={icon} />
        </span>
      )}
      <Heading className="ot-cardhead__title">{title}</Heading>
      {req && <span className="ot-minireq">Req {req}</span>}
      {action && <div className="ot-cardhead__action">{action}</div>}
    </div>
  );
}
