import { useCallback, useEffect, useRef, useState } from "react";
import Icon from "./Icon";
import useControllable from "../../hooks/useControllable";
import cx from "./cx";
import Drawer from "./Drawer";
import Button from "./Button";
import { FilterSections, OptionList, activeFilterCount, nextValues, summaryOf } from "./FilterMenu";
import useDismiss from "../../hooks/useDismiss";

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

const NARROW_QUERY = "(max-width: 640px)";
/** True on a phone-width screen (live), where fewer filters stay outside the Filters button. */
function useNarrow() {
  const get = () => typeof window !== "undefined" && Boolean(window.matchMedia?.(NARROW_QUERY).matches);
  const [narrow, setNarrow] = useState(get);
  useEffect(() => {
    const mq = window.matchMedia?.(NARROW_QUERY);
    if (!mq) return undefined;
    const on = () => setNarrow(mq.matches);
    mq.addEventListener("change", on);
    return () => mq.removeEventListener("change", on);
  }, []);
  return narrow;
}

/** One filter outside the drawer: a pill ("Status" / "Status: Paid") that opens its options right under it. */
function InlineFilter({ row }) {
  const [open, setOpen] = useState(false);
  const [alignRight, setAlignRight] = useState(false);
  const ref = useRef(null);
  const close = useCallback(() => setOpen(false), []);
  useDismiss(ref, open, close);
  // open under the pill from its left edge, or from its right edge when the menu would leave the screen
  const toggle = () => {
    if (!open && ref.current) {
      const MENU = 316 + 16; // .ot-fpop width + the page gutter
      setAlignRight(ref.current.getBoundingClientRect().left + MENU > document.documentElement.clientWidth);
    }
    setOpen((v) => !v);
  };
  return (
    <span className="ot-fbtn-wrap" ref={ref}>
      <button
        type="button"
        className={cx("ot-fbar ot-fpill", row.summary && "is-on")}
        aria-haspopup="dialog"
        aria-expanded={open}
        onClick={toggle}
      >
        <span className="ot-fpill__text">{row.summary ? `${row.label}: ${row.summary}` : row.label}</span>
        <Icon name="chevDown" size={14} />
      </button>
      {open && (
        <div className={cx("ot-fmenu ot-fpop", alignRight && "is-right")} role="dialog" aria-label={row.label}>
          <div className="ot-fmenu__top">
            <span className="ot-fmenu__title">{row.label}</span>
            {row.summary && (
              <button type="button" className="ot-fmenu__clear" onClick={row.clear}>
                Clear
              </button>
            )}
          </div>
          <div className="ot-fpop__body">{row.render(close)}</div>
        </div>
      )}
    </span>
  );
}

/**
 * THE way every list is filtered (the request lists of the Decisions pages use FilterButton instead). How many
 * filters stay outside depends on how many there are:
 *  - 1 filter:     inline only, no side panel
 *  - 2-3 filters:  all inline on a computer; on a phone the first stays out and the rest go in a "Filters" button
 *  - 4+ filters:   the first 2 inline (put the main ones first) + a "Filters (N)" button whose side panel has
 *                  every filter (the pinned ones too, for the full picture)
 * An inline filter is a pill ("Status: Paid") that opens its options under it. The side panel shows every filter as
 * a collapsible card row; changes apply at once, "Clear all" empties every filter and "Done" closes it.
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
  const narrow = useNarrow();
  const active = activeFilterCount(filters, vals, extra);

  // every filter as one row, in the page's order (the first ones are the main ones)
  const rows = [
    ...filters.map((def) => ({
      id: def.id,
      label: def.label,
      summary: summaryOf(def, vals),
      clear: () => {
        const next = { ...vals };
        delete next[def.id];
        setCurrent(next);
      },
      // a single-choice filter closes once chosen; a multiple-choice one stays open for more ticks
      render: (close) => (
        <OptionList
          def={def}
          values={vals}
          onToggle={(d, v) => {
            setCurrent(nextValues(vals, d, v));
            if (!d.multiple) close();
          }}
        />
      ),
    })),
    ...extra.map((x) => ({
      id: x.id,
      label: x.label,
      summary: x.summary,
      clear: () => {
        if (x.onClear) return x.onClear();
        const next = { ...vals };
        delete next[x.id];
        return setCurrent(next);
      },
      render: () => x.content,
    })),
  ];
  const total = rows.length;
  const pinnedCount = total <= 1 ? total : total <= 3 ? (narrow ? 1 : total) : 2;
  const pinned = rows.slice(0, pinnedCount);
  const needsPanel = pinnedCount < total;

  return (
    <div className="ot-filterbar">
      {pinned.map((row) => (
        <InlineFilter key={row.id} row={row} />
      ))}

      {needsPanel && (
        <button type="button" className={cx("ot-fbar", active > 0 && "is-on")} onClick={() => setOpen(true)} aria-haspopup="dialog">
          <Icon name="filter" size={15} />
          <span>{title}</span>
          {active > 0 && <span className="ot-fbar__count">{active}</span>}
        </button>
      )}

      {needsPanel && (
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
      )}
    </div>
  );
}
