import Icon from "./Icon";

/** Labelled fact: uppercase 11px key over a 14px semibold value. Lay out in an ot-grid--4. */
export default function KeyValue({ label, value, icon }) {
  return (
    <div className="ot-kv">
      <div className="ot-kv__k">
        {icon && <Icon name={icon} size={14} />}
        {label}
      </div>
      <div className="ot-kv__v">{value ?? "—"}</div>
    </div>
  );
}
