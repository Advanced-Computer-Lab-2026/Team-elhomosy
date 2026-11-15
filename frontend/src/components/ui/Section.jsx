import Icon from "./Icon";
import cx from "./cx";

/**
 * A titled part of a page, WITHOUT a box. Use it for details, profiles, forms, dashboards and settings.
 * (Cards are only for items people compare side by side.) Consecutive sections get a thin divider between them.
 *
 * <Section title="Swap requests you can accept" description="One line, only if it helps." action={<Button>…</Button>}>
 *   …content…
 * </Section>
 */
export default function Section({ title, description, icon, action, as: Component = "section", headingLevel = 2, className, children, ...rest }) {
  const Heading = `h${headingLevel}`;
  return (
    <Component className={cx("ot-section", className)} {...rest}>
      {(title || action) && (
        <div className="ot-section__head">
          <div className="ot-section__titles">
            {title && (
              <Heading className="ot-section__title">
                {icon && <Icon name={icon} size={18} />}
                {title}
              </Heading>
            )}
            {description && <div className="ot-section__desc">{description}</div>}
          </div>
          {action && <div className="ot-section__action">{action}</div>}
        </div>
      )}
      {children}
    </Component>
  );
}

/** Label / value rows (details, summaries, receipts). rows: [{ label, value, total? }] */
export function Facts({ rows = [], className }) {
  return (
    <dl className={cx("ot-facts", className)}>
      {rows
        .filter(Boolean)
        .map((r) => (
          <div key={r.label} className={cx("ot-facts__row", r.total && "ot-facts__row--total")}>
            <dt>{r.label}</dt>
            <dd>{r.value ?? "—"}</dd>
          </div>
        ))}
    </dl>
  );
}
