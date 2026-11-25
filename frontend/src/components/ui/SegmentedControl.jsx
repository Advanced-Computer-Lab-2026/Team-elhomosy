import Icon from "./Icon";
import useControllable from "../../hooks/useControllable";

const normalize = (o) => (typeof o === "string" ? { value: o, label: o } : o);

/**
 * Switches between 2–6 views/scopes of the SAME list (All / Published / Drafts, My students / All students).
 * Not for navigation: use Tabs or the sidebar.
 * shape (optional): "pill" = fully rounded and as tall as the pill filter buttons (46px), for a filter row.
 */
export default function SegmentedControl({ options = [], value, defaultValue, onChange, label, shape }) {
  const opts = options.map(normalize);
  const [current, setCurrent] = useControllable(value, defaultValue ?? opts[0]?.value, onChange);

  const onKeyDown = (e) => {
    const i = opts.findIndex((o) => o.value === current);
    if (e.key === "ArrowRight") setCurrent(opts[(i + 1) % opts.length].value);
    if (e.key === "ArrowLeft") setCurrent(opts[(i - 1 + opts.length) % opts.length].value);
  };

  return (
    <div className={shape === "pill" ? "ot-seg ot-seg--pill" : "ot-seg"} role="radiogroup" aria-label={label} onKeyDown={onKeyDown}>
      {opts.map((o) => {
        const on = o.value === current;
        return (
          <button
            key={o.value}
            type="button"
            role="radio"
            aria-checked={on}
            tabIndex={on ? 0 : -1}
            className="ot-seg__item"
            onClick={() => setCurrent(o.value)}
          >
            {o.icon && <Icon name={o.icon} size={14} />}
            {o.label}
          </button>
        );
      })}
    </div>
  );
}
