import Icon from "./Icon";
import useControllable from "../../hooks/useControllable";

/**
 * Sections of one page about one thing (a student: Overview / Schedule / Academic history).
 * tabs: [{ id, label, icon?, count? }]. Render the panel yourself based on the value.
 */
export default function Tabs({ tabs = [], value, defaultValue, onChange, label }) {
  const [current, setCurrent] = useControllable(value, defaultValue ?? tabs[0]?.id, onChange);

  const onKeyDown = (e) => {
    const i = tabs.findIndex((t) => t.id === current);
    if (e.key === "ArrowRight") setCurrent(tabs[(i + 1) % tabs.length].id);
    if (e.key === "ArrowLeft") setCurrent(tabs[(i - 1 + tabs.length) % tabs.length].id);
  };

  return (
    <div className="ot-tabs" role="tablist" aria-label={label} onKeyDown={onKeyDown}>
      {tabs.map((t) => {
        const on = t.id === current;
        return (
          <button
            key={t.id}
            type="button"
            role="tab"
            aria-selected={on}
            tabIndex={on ? 0 : -1}
            className="ot-tab"
            onClick={() => setCurrent(t.id)}
          >
            {t.icon && <Icon name={t.icon} size={15} />}
            {t.label}
            {t.count != null && <span className="ot-tab__count">{t.count}</span>}
          </button>
        );
      })}
    </div>
  );
}
