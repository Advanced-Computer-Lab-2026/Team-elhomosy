import Icon from "./Icon";

/** Loading indicator for sections that are fetching. */
export default function Spinner({ label = "Loading…", size = 20 }) {
  return (
    <div className="ot-empty" role="status" aria-live="polite">
      <Icon name="loader" size={size} className="ot-spin" color="var(--primary)" />
      <span>{label}</span>
    </div>
  );
}
