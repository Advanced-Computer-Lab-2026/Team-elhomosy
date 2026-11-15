import { useCallback, useRef, useState } from "react";
import Icon from "./Icon";
import useControllable from "../../hooks/useControllable";
import useDismiss from "../../hooks/useDismiss";
import cx from "./cx";

const normalize = (o) => (typeof o === "string" ? { value: o, label: o } : o);

/** One filter chip. Unused: dashed "+ Label". Active: teal "Label: value" with an x. */
export function FilterChip({ label, active, valueLabel, onClick, onClear, expanded }) {
  if (active) {
    return (
      <span className="ot-chip ot-chip--active" style={{ padding: 0 }}>
        <button
          type="button"
          onClick={onClick}
          aria-expanded={expanded}
          aria-haspopup="listbox"
          style={{ all: "unset", cursor: "pointer", padding: "0 4px 0 12px", height: "100%", display: "inline-flex", alignItems: "center" }}
        >
          {label}: {valueLabel}
        </button>
        <button
          type="button"
          className="ot-chip__x"
          aria-label={`Clear ${label} filter`}
          onClick={onClear}
          style={{ border: "none", color: "inherit", cursor: "pointer", marginRight: 6 }}
        >
          <Icon name="x" size={12} strokeWidth={2.2} />
        </button>
      </span>
    );
  }
  return (
    <button type="button" className="ot-chip" onClick={onClick} aria-expanded={expanded} aria-haspopup="listbox">
      <Icon name="plus" size={13} color="var(--muted)" />
      {label}
      <Icon name="chevDown" size={14} color="var(--muted)" />
    </button>
  );
}

/**
 * THE way every list is filtered. See the Filtering guide in the design system.
 *
 * filters: [{ id: "major", label: "Major", options: ["CS", "DMET"], multiple: true }]
 * values:  { major: ["CS", "DMET"] }   (missing/empty = not filtering on it)
 * - different chips combine with AND, values inside one chip with OR (the backend does this)
 * - resultLabel: "Showing 8 of 412"
 * Pair with useUrlFilters: <FilterBar values={filters} onChange={setFilters} />
 */
export default function FilterBar({ filters = [], values, defaultValues = {}, onChange, resultLabel }) {
  const [current, setCurrent] = useControllable(values, defaultValues, onChange);
  const vals = current ?? {};
  const [openId, setOpenId] = useState(null);
  // Only the OPEN chip and its menu count as "inside": a click anywhere else (empty space in the filter row,
  // the result count, the table, another chip...) closes the menu.
  const openRef = useRef(null);
  const close = useCallback(() => setOpenId(null), []);
  useDismiss(openRef, openId !== null, close);

  const setFilter = (id, arr) => {
    const next = { ...vals };
    if (arr.length) next[id] = arr;
    else delete next[id];
    setCurrent(next);
  };
  const anyActive = filters.some((f) => (vals[f.id] ?? []).length > 0);

  return (
    <div className="ot-filterbar">
      <span className="ot-filterbar__label">
        <Icon name="filter" size={14} />
        Filters
      </span>

      {filters.map((f) => {
        const selected = vals[f.id] ?? [];
        const opts = (f.options ?? []).map(normalize);
        const labelOf = (v) => opts.find((o) => o.value === v)?.label ?? v;
        const valueLabel = selected.length > 2 ? `${labelOf(selected[0])} +${selected.length - 1}` : selected.map(labelOf).join(", ");
        const isOpen = openId === f.id;

        const pick = (o) => {
          const on = selected.includes(o.value);
          if (f.multiple) setFilter(f.id, on ? selected.filter((x) => x !== o.value) : [...selected, o.value]);
          else {
            setFilter(f.id, on ? [] : [o.value]);
            setOpenId(null);
          }
        };

        return (
          <div key={f.id} className="ot-chipwrap" ref={isOpen ? openRef : undefined}>
            <FilterChip
              label={f.label}
              active={selected.length > 0}
              valueLabel={valueLabel}
              expanded={isOpen}
              onClick={() => setOpenId(isOpen ? null : f.id)}
              onClear={() => setFilter(f.id, [])}
            />
            {isOpen && (
              <ul className="ot-menu" role="listbox" aria-label={f.label} aria-multiselectable={f.multiple || undefined}>
                <li className="ot-menu__head" role="presentation">
                  {f.label}
                  {selected.length > 0 && (
                    <button type="button" onClick={() => setFilter(f.id, [])}>
                      Reset
                    </button>
                  )}
                </li>
                {opts.map((o) => {
                  const on = selected.includes(o.value);
                  return (
                    <li
                      key={o.value}
                      role="option"
                      aria-selected={on}
                      tabIndex={0}
                      className={cx("ot-menu__item")}
                      onClick={() => pick(o)}
                      onKeyDown={(e) => {
                        if (e.key === "Enter" || e.key === " ") {
                          e.preventDefault();
                          pick(o);
                        }
                      }}
                    >
                      {f.multiple && <input type="checkbox" checked={on} readOnly tabIndex={-1} style={{ accentColor: "var(--primary)" }} />}
                      {o.label}
                      {!f.multiple && on && (
                        <span className="ot-menu__check">
                          <Icon name="check" size={15} />
                        </span>
                      )}
                    </li>
                  );
                })}
              </ul>
            )}
          </div>
        );
      })}

      {anyActive && (
        <button type="button" className="ot-filterbar__clear" onClick={() => setCurrent({})}>
          Clear all
        </button>
      )}
      {resultLabel && (
        <span className="ot-filterbar__count" aria-live="polite">
          {resultLabel}
        </span>
      )}
    </div>
  );
}
