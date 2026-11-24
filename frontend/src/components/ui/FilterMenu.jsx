import { useCallback, useEffect, useRef, useState } from "react";
import Icon from "./Icon";
import cx from "./cx";
import useDismiss from "../../hooks/useDismiss";
import "./filtermenu.css";

/**
 * The one way tables are filtered: a "Filters" button (with the number of active filters) that opens a dropdown.
 * In the dropdown every filter is a collapsible section (like the sidebar): open "Student type" to see its options
 * and tick them. Long lists get a search box and "View all…". The chosen values show as chips under the button,
 * each with an × to remove it. Changes apply at once; a click outside or Escape closes the dropdown.
 *
 *   defs:     [{ id: "status", label: "Status", options: ["Draft", { value: "x", label: "X" }], multiple: true }]
 *   values:   { status: ["Draft"] }      onChange(nextValues)
 *   extra:    more sections that are not option lists (dates):
 *             [{ id, label, summary: "1 Nov – 15 Nov" (shown as a chip when set), content: <fields/>, onClear }]
 * A filter without `multiple` takes one value: ticking another option replaces it.
 */

const optionOf = (o) => (typeof o === "string" ? { value: o, label: o } : o);
const SHORT_LIST = 4; // options shown before "View all…"

/** One filter's options: custom check rows, with a search box and "View all…" when the list is long. */
export function OptionList({ def, values, onToggle }) {
  const [query, setQuery] = useState("");
  const [all, setAll] = useState(false);
  const options = (def.options ?? []).map(optionOf);
  const chosen = values[def.id] ?? [];
  const q = query.trim().toLowerCase();
  const matches = q ? options.filter((o) => String(o.label).toLowerCase().includes(q)) : options;
  const shown = all || q ? matches : matches.slice(0, SHORT_LIST);
  if (!options.length) return <span className="ot-fx__empty">No options yet.</span>;
  return (
    <div className="ot-fx__list" role="group" aria-label={def.label}>
      {options.length > SHORT_LIST && (
        <label className="ot-fx__search">
          <Icon name="search" size={14} />
          <input value={query} onChange={(e) => setQuery(e.target.value)} placeholder={`Search ${def.label.toLowerCase()}`} aria-label={`Search ${def.label}`} />
        </label>
      )}
      {shown.map((o) => {
        const on = chosen.includes(o.value);
        return (
          <button key={o.value} type="button" role={def.multiple ? "checkbox" : "radio"} aria-checked={on} className={cx("ot-fx__opt", on && "is-on", !def.multiple && "is-single")} onClick={() => onToggle(def, o.value)}>
            <span className="ot-fx__box" aria-hidden="true">
              {on && <Icon name="check" size={12} strokeWidth={3} />}
            </span>
            <span className="ot-fx__optlabel">{o.label}</span>
          </button>
        );
      })}
      {q && !matches.length && <span className="ot-fx__empty">No match for "{query}".</span>}
      {!q && matches.length > SHORT_LIST && (
        <button type="button" className="ot-fx__more" onClick={() => setAll((v) => !v)}>
          {all ? "Show less" : `View all ${matches.length}`}
          <Icon name="chevDown" size={13} className={all ? "is-up" : undefined} />
        </button>
      )}
    </div>
  );
}

/** What a closed row shows under its name: "Any", "Normal", "CS, DMET" or "3 selected". */
export function summaryOf(def, values) {
  const chosen = values[def.id] ?? [];
  if (!chosen.length) return "";
  if (chosen.length > 2) return `${chosen.length} selected`;
  const opts = (def.options ?? []).map(optionOf);
  return chosen.map((v) => opts.find((o) => o.value === v)?.label ?? v).join(", ");
}

export const nextValues = (values, def, value) => {
  const current = values[def.id] ?? [];
  const on = current.includes(value);
  const next = !def.multiple ? (on ? [] : [value]) : on ? current.filter((v) => v !== value) : [...current, value];
  const out = { ...values };
  if (next.length) out[def.id] = next;
  else delete out[def.id];
  return out;
};

/**
 * Every filter as a collapsible card row (like the sidebar): its name, what is chosen ("Any" when nothing), a count
 * and a chevron. Click a row to open its options (one row open at a time; it opens with a short slide).
 * Used inside the Filters side panel (FilterBar) and the Filters dropdown (request lists).
 */
export function FilterSections({ defs = [], values = {}, onChange, extra = [] }) {
  const [openRow, setOpenRow] = useState(defs[0]?.id ?? extra[0]?.id ?? null);
  const toggle = (def, value) => onChange(nextValues(values, def, value));
  const rows = [
    ...defs.map((def) => ({ id: def.id, label: def.label, summary: summaryOf(def, values), count: (values[def.id] ?? []).length, content: <OptionList def={def} values={values} onToggle={toggle} /> })),
    ...extra.map((x) => ({ ...x, count: x.summary ? 1 : 0 })),
  ];
  return (
    <div className="ot-fx">
      {rows.map((row) => {
        const isOpen = openRow === row.id;
        const bodyId = `ot-fx-${row.id}`;
        return (
          <section key={row.id} className={cx("ot-fx__row", isOpen && "is-open", row.count > 0 && "is-active")}>
            <button type="button" className="ot-fx__head" aria-expanded={isOpen} aria-controls={bodyId} onClick={() => setOpenRow(isOpen ? null : row.id)}>
              <span className="ot-fx__text">
                <span className="ot-fx__label">{row.label}</span>
                <span className="ot-fx__summary">{row.summary || "Any"}</span>
              </span>
              {row.count > 0 && <span className="ot-fx__count">{row.count}</span>}
              <Icon name="chevDown" size={16} className="ot-fx__chev" />
            </button>
            <div className="ot-fx__body" id={bodyId} aria-hidden={!isOpen}>
              <div className="ot-fx__inner">{isOpen && row.content}</div>
            </div>
          </section>
        );
      })}
    </div>
  );
}

/** The dropdown itself: "Filters" header with Clear all, then one collapsible row per filter. */
export function FilterMenu({ onClose, defs = [], values = {}, onChange, extra = [] }) {
  // `values` holds the extra sections' keys too (e.g. from / to), so one onChange({}) clears every filter.
  return (
    <div className="ot-fmenu" role="dialog" aria-label="Filters">
      <div className="ot-fmenu__top">
        <span className="ot-fmenu__title">Filters</span>
        <button type="button" className="ot-fmenu__clear" onClick={() => onChange({})}>
          Clear all
        </button>
        <button type="button" className="ot-fmenu__close" aria-label="Close filters" onClick={onClose}>
          <Icon name="x" size={15} />
        </button>
      </div>
      <FilterSections defs={defs} values={values} onChange={onChange} extra={extra} />
    </div>
  );
}

/** The active filters as small chips, each with an × to remove it. Renders nothing when no filter is on. */
export function ActiveChips({ defs = [], values = {}, onChange, extra = [] }) {
  const chips = [];
  defs.forEach((def) =>
    (values[def.id] ?? []).forEach((v) => {
      const o = (def.options ?? []).map(optionOf).find((x) => x.value === v);
      chips.push({ key: `${def.id}-${v}`, label: o?.label ?? v, title: def.label, remove: () => onChange(nextValues(values, def, v)) });
    })
  );
  extra.forEach((x) => x.summary && x.onClear && chips.push({ key: x.id, label: x.summary, title: x.label, remove: x.onClear }));
  if (!chips.length) return null;
  return (
    <div className="ot-fchips">
      {chips.map((c) => (
        <span key={c.key} className="ot-fchip" title={c.title}>
          {c.label}
          <button type="button" aria-label={`Remove ${c.title}: ${c.label}`} onClick={c.remove}>
            <Icon name="x" size={11} />
          </button>
        </span>
      ))}
    </div>
  );
}

/** How many filters are on (each filter or extra section counts once). */
export const activeFilterCount = (defs = [], values = {}, extra = []) =>
  defs.filter((d) => (values[d.id] ?? []).length > 0).length + extra.filter((x) => x.summary).length;

/**
 * The "Filters" button and its dropdown. `count` defaults to the number of active filters.
 * iconOnly: just the filter icon (the request lists, where the column is narrow); the label stays for screen readers.
 */
export function FilterButton({ defs = [], values = {}, onChange, extra = [], count, onOpenChange, iconOnly = false }) {
  const [open, setOpen] = useState(false);
  // lets the page react while the dropdown is open (the triage lists blur behind it)
  useEffect(() => {
    onOpenChange?.(open);
  }, [open, onOpenChange]);
  const ref = useRef(null);
  const close = useCallback(() => setOpen(false), []);
  useDismiss(ref, open, close);
  const n = count ?? activeFilterCount(defs, values, extra);
  return (
    <span className="ot-fbtn-wrap" ref={ref}>
      <button
        type="button"
        className={cx("ot-fbtn", n > 0 && "is-on", iconOnly && "ot-fbtn--icon")}
        aria-haspopup="dialog"
        aria-expanded={open}
        aria-label={iconOnly ? (n > 0 ? `Filters, ${n} active` : "Filters") : undefined}
        title={iconOnly ? "Filters" : undefined}
        onClick={() => setOpen((v) => !v)}
      >
        <Icon name="filter" size={15} />
        {!iconOnly && "Filters"}
        {n > 0 && <span className="ot-fbtn__count">{n}</span>}
      </button>
      {open && <FilterMenu onClose={close} defs={defs} values={values} onChange={onChange} extra={extra} />}
    </span>
  );
}
