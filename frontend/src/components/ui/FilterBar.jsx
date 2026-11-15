import { useCallback, useRef, useState } from "react";
import Icon from "./Icon";
import Drawer from "./Drawer";
import Button from "./Button";
import useControllable from "../../hooks/useControllable";
import useDismiss from "../../hooks/useDismiss";
import cx from "./cx";

const normalize = (o) => (typeof o === "string" ? { value: o, label: o } : o);

/** One filter chip. Unused: dashed "+ Label". Active: teal "Label: value" with an x. */
export function FilterChip({ label, active, valueLabel, onClick, onClear, expanded }) {
  if (active) {
    return (
      <span className="ot-chip ot-chip--active">
        <button type="button" className="ot-chip__btn" onClick={onClick} aria-expanded={expanded} aria-haspopup="listbox">
          {label}: {valueLabel}
        </button>
        <button type="button" className="ot-chip__x" aria-label={`Clear ${label} filter`} onClick={onClear}>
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
 *          Put the most important filters FIRST: only the first `visible` (default 3) show as chips.
 *          All the others go in one "All filters" window (a filter that is in use always shows as a chip too).
 * values:  { major: ["CS", "DMET"] }   (missing/empty = not filtering on it)
 * - different chips combine with AND, values inside one chip with OR (the backend does this)
 * - resultLabel: "Showing 8 of 412"
 * Pair with useUrlFilters: <FilterBar values={filters} onChange={setFilters} />
 */
export default function FilterBar({ filters = [], values, defaultValues = {}, onChange, resultLabel, visible = 3 }) {
  const [current, setCurrent] = useControllable(values, defaultValues, onChange);
  const vals = current ?? {};
  const [openId, setOpenId] = useState(null);
  const [allOpen, setAllOpen] = useState(false);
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
  const isActive = (f) => (vals[f.id] ?? []).length > 0;
  const anyActive = filters.some(isActive);

  const hasMore = filters.length > visible;
  const shown = filters.filter((f, i) => i < visible || isActive(f));
  const activeCount = filters.filter(isActive).length;

  const toggleValue = (f, value) => {
    const selected = vals[f.id] ?? [];
    const on = selected.includes(value);
    if (f.multiple) setFilter(f.id, on ? selected.filter((x) => x !== value) : [...selected, value]);
    else setFilter(f.id, on ? [] : [value]);
    return on;
  };

  return (
    <div className="ot-filterbar">
      {shown.map((f) => {
        const selected = vals[f.id] ?? [];
        const opts = (f.options ?? []).map(normalize);
        const labelOf = (v) => opts.find((o) => o.value === v)?.label ?? v;
        const valueLabel = selected.length > 2 ? `${labelOf(selected[0])} +${selected.length - 1}` : selected.map(labelOf).join(", ");
        const isOpen = openId === f.id;

        const pick = (o) => {
          toggleValue(f, o.value);
          if (!f.multiple) setOpenId(null);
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
                      {f.multiple && <input type="checkbox" checked={on} readOnly tabIndex={-1} className="ot-check-input" />}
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

      {hasMore && (
        <button type="button" className="ot-filterbar__all" onClick={() => setAllOpen(true)} aria-haspopup="dialog">
          <Icon name="sliders" size={14} />
          All filters
          {activeCount > 0 && <span className="ot-filterbar__allcount">{activeCount}</span>}
        </button>
      )}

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

      <Drawer
        open={allOpen}
        onClose={() => setAllOpen(false)}
        title="All filters"
        footer={
          <>
            <Button variant="ghost" onClick={() => setCurrent({})} disabled={!anyActive}>
              Clear all
            </Button>
            <Button variant="primary" className="ot-push" onClick={() => setAllOpen(false)}>
              {resultLabel ? `Show results (${resultLabel.replace(/^Showing\s+/i, "")})` : "Show results"}
            </Button>
          </>
        }
      >
        {filters.map((f) => {
          const selected = vals[f.id] ?? [];
          return (
            <fieldset key={f.id} className="ot-filtergroup">
              <legend>{f.label}</legend>
              <div className="ot-filtergroup__opts">
                {(f.options ?? []).map(normalize).map((o) => (
                  <button key={o.value} type="button" className="ot-filteropt" aria-pressed={selected.includes(o.value)} onClick={() => toggleValue(f, o.value)}>
                    {o.label}
                  </button>
                ))}
              </div>
            </fieldset>
          );
        })}
      </Drawer>
    </div>
  );
}
