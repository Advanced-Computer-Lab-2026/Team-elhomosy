import { useState } from "react";
import Icon from "./Icon";
import useControllable from "../../hooks/useControllable";
import cx from "./cx";
import Drawer from "./Drawer";
import Button from "./Button";
import { FilterSections, activeFilterCount } from "./FilterMenu";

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
 * THE way every list is filtered: ONE "Filters" button (with the number of active filters). It opens a side panel
 * from the right where every filter is a collapsible card row; open a row and tick its options. Changes apply at
 * once; "Clear all" empties every filter and "Done" closes the panel. Nothing else filters the table from outside.
 *
 * filters: [{ id: "major", label: "Major", options: ["CS", "DMET"], multiple: true }]
 * values:  { major: ["CS", "DMET"] }   (missing/empty = not filtering on it)
 * extra:   more rows that are not option lists, e.g. dates:
 *          [{ id, label, summary: "1 Nov – 15 Nov" (empty = not set), content: <date fields/> }]
 *          Their keys live in `values` too, so Clear all (onChange({})) clears them.
 * - different filters combine with AND, values inside one filter with OR (the backend does this)
 * Pair with useUrlFilters: <FilterBar filters={defs} values={filters} onChange={setFilters} />
 */
export default function FilterBar({ filters = [], values, defaultValues = {}, onChange, extra = [], title = "Filters" }) {
  const [current, setCurrent] = useControllable(values, defaultValues, onChange);
  const vals = current ?? {};
  const [open, setOpen] = useState(false);
  const active = activeFilterCount(filters, vals, extra);

  return (
    <div className="ot-filterbar">
      <button type="button" className={cx("ot-fbar", active > 0 && "is-on")} onClick={() => setOpen(true)} aria-haspopup="dialog">
        <Icon name="sliders" size={15} />
        <span>{title}</span>
        {active > 0 && <span className="ot-fbar__count">{active}</span>}
      </button>

      <Drawer
        open={open}
        onClose={() => setOpen(false)}
        title={title}
        description={active ? `${active} ${active === 1 ? "filter" : "filters"} on · the list updates as you choose` : "Choose what to show. The list updates as you choose."}
        footer={
          <div className="ot-fpanel__foot">
            <Button variant="ghost" onClick={() => setCurrent({})} disabled={!active}>
              Clear all
            </Button>
            <Button variant="primary" onClick={() => setOpen(false)}>
              Done
            </Button>
          </div>
        }
      >
        <FilterSections defs={filters} values={vals} onChange={setCurrent} extra={extra} />
      </Drawer>
    </div>
  );
}
