import Icon from "./Icon";
import cx from "./cx";

/**
 * White bordered container. ONLY for items people compare side by side (e.g. the swap groups a student chooses
 * between). Details, profiles, forms and dashboards use <Section> instead. Never nest cards.
 */
export default function Card({ as: Component = "section", padding, className, style, children, ...rest }) {
  return (
    <Component className={cx("ot-card", className)} style={padding != null ? { padding, ...style } : style} {...rest}>
      {children}
    </Component>
  );
}

/** Card title row: teal icon tile, 15px bold title, optional small req label, actions on the right. */
// `req` is accepted but not shown: the app shows no requirement tags (see ReqChip.jsx).
// eslint-disable-next-line no-unused-vars
export function CardHeader({ title, icon, req, action, as: Heading = "h3" }) {
  return (
    <div className="ot-cardhead">
      {icon && (
        <span className="ot-cardhead__icon">
          <Icon name={icon} />
        </span>
      )}
      <Heading className="ot-cardhead__title">{title}</Heading>
      {action && <div className="ot-cardhead__action">{action}</div>}
    </div>
  );
}
