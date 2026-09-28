import Icon from "./Icon";

/** Small card with a label, an icon tile and one big value. Use 3–5 in a row. */
export default function Stat({ label, value, icon, hint }) {
  return (
    <div className="ot-card ot-stat">
      <div className="ot-stat__top">
        <span>{label}</span>
        {icon && (
          <span className="ot-stat__icon">
            <Icon name={icon} size={15} />
          </span>
        )}
      </div>
      <div className="ot-stat__value">{value}</div>
      {hint && <div className="ot-stat__hint">{hint}</div>}
    </div>
  );
}
