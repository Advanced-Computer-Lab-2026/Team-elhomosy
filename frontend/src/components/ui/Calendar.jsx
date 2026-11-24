import { useCallback, useEffect, useId, useMemo, useRef, useState } from "react";
import Icon from "./Icon";
import cx from "./cx";
import useDismiss from "../../hooks/useDismiss";
import "./calendar.css";

/*
 * THE date picker of the platform (replaces every native <input type="date">). Dates are "YYYY-MM-DD" strings,
 * the same format the URL filters and the API use, and are handled as local calendar days (no time zone shifts).
 *
 *   <Calendar value="2026-11-24" onChange={setDay} />                        one day (filters: "Submitted on")
 *   <Calendar mode="range" value={{ from, to }} onChange={setRange} />      a range (filters: "Submitted between")
 *   <DateField label="Term start" value={v} onChange={setV} error={e} />    a form field that opens the calendar
 *
 * Gets you there fast: quick picks (Today, Last 7 days…), a click on the month name jumps to any month or year,
 * and the keyboard works (arrows move a day / week, PageUp / PageDown a month, Enter picks).
 */

const pad = (n) => String(n).padStart(2, "0");
export const toIso = (d) => `${d.getFullYear()}-${pad(d.getMonth() + 1)}-${pad(d.getDate())}`;
export const fromIso = (s) => {
  const [y, m, d] = String(s ?? "").split("-").map(Number);
  return y && m && d ? new Date(y, m - 1, d) : null;
};
const addDays = (iso, n) => {
  const d = fromIso(iso);
  d.setDate(d.getDate() + n);
  return toIso(d);
};
const addMonths = (iso, n) => {
  const d = fromIso(iso);
  const day = d.getDate();
  d.setDate(1);
  d.setMonth(d.getMonth() + n);
  const last = new Date(d.getFullYear(), d.getMonth() + 1, 0).getDate();
  d.setDate(Math.min(day, last));
  return toIso(d);
};
const todayIso = () => toIso(new Date());

/** "24 Nov 2026" (or "24 Nov" with short = true) */
export const formatDay = (iso, { short = false } = {}) => {
  const d = fromIso(iso);
  if (!d) return "";
  return d.toLocaleDateString("en-GB", short ? { day: "numeric", month: "short" } : { day: "numeric", month: "short", year: "numeric" });
};

/** The From / To boxes: no year when it is this year, so they fit narrow menus */
const endLabel = (iso) => formatDay(iso, { short: fromIso(iso).getFullYear() === new Date().getFullYear() });

const WEEKDAYS = ["Su", "Mo", "Tu", "We", "Th", "Fr", "Sa"];
const MONTHS = ["Jan", "Feb", "Mar", "Apr", "May", "Jun", "Jul", "Aug", "Sep", "Oct", "Nov", "Dec"];

/** Quick picks: one tap for the dates people ask for most. */
function presetsFor(mode) {
  const t = todayIso();
  if (mode === "range") {
    const first = `${t.slice(0, 8)}01`;
    return [
      { id: "today", label: "Today", value: { from: t, to: t } },
      { id: "7", label: "Last 7 days", value: { from: addDays(t, -6), to: t } },
      { id: "30", label: "Last 30 days", value: { from: addDays(t, -29), to: t } },
      { id: "month", label: "This month", value: { from: first, to: t } },
    ];
  }
  return [
    { id: "today", label: "Today", value: t },
    { id: "yesterday", label: "Yesterday", value: addDays(t, -1) },
  ];
}

/** The 6 weeks shown for a month (always 6 rows, so the calendar never changes height). */
function monthGrid(year, month) {
  const first = new Date(year, month, 1);
  const start = new Date(year, month, 1 - first.getDay());
  return Array.from({ length: 42 }, (_, i) => {
    const d = new Date(start.getFullYear(), start.getMonth(), start.getDate() + i);
    return { iso: toIso(d), day: d.getDate(), inMonth: d.getMonth() === month };
  });
}

export default function Calendar({ mode = "single", value, onChange, min, max, presets = true, className }) {
  const range = mode === "range";
  const from = range ? value?.from || "" : "";
  const to = range ? value?.to || "" : "";
  const single = range ? "" : value || "";
  const anchor = (range ? to || from : single) || todayIso();

  const [view, setView] = useState(() => ({ y: fromIso(anchor).getFullYear(), m: fromIso(anchor).getMonth() }));
  const [picker, setPicker] = useState(false); // the month / year view
  const [hover, setHover] = useState("");
  const [focusIso, setFocusIso] = useState(anchor);
  const gridRef = useRef(null);
  const moved = useRef(false); // focus follows the keyboard only, never steals it on open
  const titleId = useId();

  // a value chosen from outside (a quick pick, Clear) brings its month into view
  useEffect(() => {
    const d = fromIso(anchor);
    setView({ y: d.getFullYear(), m: d.getMonth() });
    setFocusIso(anchor);
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [from, to, single]);

  useEffect(() => {
    if (!moved.current) return;
    moved.current = false;
    gridRef.current?.querySelector(`[data-iso="${focusIso}"]`)?.focus();
  }, [focusIso, view]);

  const disabled = (iso) => (min && iso < min) || (max && iso > max);
  const pickingEnd = range && from && !to;

  const pick = (iso) => {
    if (disabled(iso)) return;
    if (!range) return onChange?.(iso === single ? "" : iso);
    if (!from || to) return onChange?.({ from: iso, to: "" }); // start a new range
    if (iso < from) return onChange?.({ from: iso, to: from }); // picked backwards: swap
    return onChange?.({ from, to: iso });
  };

  const moveFocus = (iso) => {
    const d = fromIso(iso);
    moved.current = true;
    setFocusIso(iso);
    setView({ y: d.getFullYear(), m: d.getMonth() });
  };
  const onKeyDown = (e) => {
    const steps = { ArrowLeft: -1, ArrowRight: 1, ArrowUp: -7, ArrowDown: 7 };
    if (steps[e.key]) moveFocus(addDays(focusIso, steps[e.key]));
    else if (e.key === "PageUp") moveFocus(addMonths(focusIso, -1));
    else if (e.key === "PageDown") moveFocus(addMonths(focusIso, 1));
    else if (e.key === "Home") moveFocus(addDays(focusIso, -fromIso(focusIso).getDay()));
    else if (e.key === "End") moveFocus(addDays(focusIso, 6 - fromIso(focusIso).getDay()));
    else return;
    e.preventDefault();
  };

  const shift = (n) => setView(({ y, m }) => ({ y: y + Math.floor((m + n) / 12), m: (((m + n) % 12) + 12) % 12 }));
  const days = useMemo(() => monthGrid(view.y, view.m), [view]);
  // focus stays inside the shown month, so Tab always lands on a visible day
  const tabIso = days.some((d) => d.iso === focusIso) ? focusIso : days.find((d) => d.inMonth).iso;
  const today = todayIso();
  const end = to || (pickingEnd && hover >= from ? hover : "");
  const quick = presets ? presetsFor(mode) : [];
  const isQuick = (p) => (range ? p.value.from === from && p.value.to === to : p.value === single);
  const hasValue = range ? Boolean(from || to) : Boolean(single);

  return (
    <div className={cx("ot-cal", className)}>
      {quick.length > 0 && (
        <div className="ot-cal__quick" role="group" aria-label="Quick picks">
          {quick.map((p) => (
            <button key={p.id} type="button" className={cx("ot-cal__chip", isQuick(p) && "is-on")} onClick={() => onChange?.(p.value)}>
              {p.label}
            </button>
          ))}
        </div>
      )}

      {range && (
        // which end the next click sets, and what is chosen so far
        <div className="ot-cal__ends" aria-live="polite">
          <span className={cx("ot-cal__end", !pickingEnd && "is-next")}>
            <small>From</small>
            {from ? endLabel(from) : "Pick a day"}
          </span>
          <Icon name="arrowRight" size={14} />
          <span className={cx("ot-cal__end", pickingEnd && "is-next")}>
            <small>To</small>
            {to ? endLabel(to) : pickingEnd ? "Pick a day" : "—"}
          </span>
        </div>
      )}

      <div className="ot-cal__head">
        <button type="button" className="ot-cal__nav" aria-label={picker ? "Previous year" : "Previous month"} onClick={() => (picker ? setView((v) => ({ ...v, y: v.y - 1 })) : shift(-1))}>
          <Icon name="chevLeft" size={16} />
        </button>
        <button type="button" id={titleId} className="ot-cal__title" aria-expanded={picker} onClick={() => setPicker((v) => !v)}>
          {picker ? view.y : `${new Date(view.y, view.m, 1).toLocaleDateString("en-GB", { month: "long" })} ${view.y}`}
          <Icon name="chevDown" size={14} className={picker ? "is-up" : undefined} />
        </button>
        <button type="button" className="ot-cal__nav" aria-label={picker ? "Next year" : "Next month"} onClick={() => (picker ? setView((v) => ({ ...v, y: v.y + 1 })) : shift(1))}>
          <Icon name="chevRight" size={16} />
        </button>
      </div>

      {picker ? (
        <div className="ot-cal__months" role="group" aria-labelledby={titleId}>
          {MONTHS.map((label, m) => {
            const now = new Date();
            return (
              <button
                key={label}
                type="button"
                className={cx("ot-cal__month", m === view.m && "is-on", m === now.getMonth() && view.y === now.getFullYear() && "is-today")}
                onClick={() => {
                  setView((v) => ({ ...v, m }));
                  setPicker(false);
                }}
              >
                {label}
              </button>
            );
          })}
        </div>
      ) : (
        <div className="ot-cal__grid" role="grid" aria-labelledby={titleId} ref={gridRef} onKeyDown={onKeyDown} onMouseLeave={() => setHover("")}>
          {WEEKDAYS.map((w) => (
            <span key={w} className="ot-cal__wd" role="columnheader">
              {w}
            </span>
          ))}
          {days.map((d) => {
            const selected = range ? d.iso === from || d.iso === to : d.iso === single;
            const inRange = range && from && end && d.iso > from && d.iso < end;
            const isStart = range && from && end && d.iso === from && end !== from;
            const isEnd = range && from && end && d.iso === end && end !== from;
            return (
              <button
                key={d.iso}
                type="button"
                role="gridcell"
                data-iso={d.iso}
                tabIndex={d.iso === tabIso ? 0 : -1}
                disabled={disabled(d.iso)}
                aria-selected={selected}
                aria-label={formatDay(d.iso)}
                aria-current={d.iso === today ? "date" : undefined}
                className={cx(
                  "ot-cal__day",
                  !d.inMonth && "is-out",
                  d.iso === today && "is-today",
                  selected && "is-on",
                  inRange && "is-between",
                  isStart && "is-start",
                  isEnd && "is-end"
                )}
                onClick={() => pick(d.iso)}
                onMouseEnter={() => pickingEnd && setHover(d.iso)}
                onFocus={() => setFocusIso(d.iso)}
              >
                <span>{d.day}</span>
              </button>
            );
          })}
        </div>
      )}

      <div className="ot-cal__foot">
        <button type="button" className="ot-cal__link" onClick={() => moveFocus(today)}>
          Go to today
        </button>
        {hasValue && (
          <button type="button" className="ot-cal__link" onClick={() => onChange?.(range ? { from: "", to: "" } : "")}>
            Clear
          </button>
        )}
      </div>
    </div>
  );
}

/**
 * A form field for one date (40px, like TextField): shows "24 Nov 2026" and opens the calendar under it.
 * onChange gets "YYYY-MM-DD" ("" when cleared).
 */
export function DateField({ label, value, onChange, error, hint, min, max, placeholder = "Choose a date", id, disabled }) {
  const autoId = useId();
  const fieldId = id ?? autoId;
  const [open, setOpen] = useState(false);
  const [alignRight, setAlignRight] = useState(false);
  const ref = useRef(null);
  const close = useCallback(() => setOpen(false), []);
  useDismiss(ref, open, close);
  const message = error || hint;
  const toggle = () => {
    if (!open && ref.current) setAlignRight(ref.current.getBoundingClientRect().left + 300 + 16 > document.documentElement.clientWidth);
    setOpen((v) => !v);
  };
  return (
    <div className={cx("ot-field", "ot-datefield", error && "ot-field--error")} ref={ref}>
      {label && <label htmlFor={fieldId}>{label}</label>}
      <button
        type="button"
        id={fieldId}
        className="ot-field__box ot-datefield__btn"
        aria-haspopup="dialog"
        aria-expanded={open}
        aria-invalid={error ? true : undefined}
        aria-describedby={message ? `${fieldId}-msg` : undefined}
        disabled={disabled}
        onClick={toggle}
      >
        <Icon name="calendar" />
        <span className={cx("ot-datefield__text", !value && "is-empty")}>{value ? formatDay(value) : placeholder}</span>
        <Icon name="chevDown" size={14} />
      </button>
      {open && (
        <div className={cx("ot-datefield__pop", alignRight && "is-right")} role="dialog" aria-label={label ?? "Choose a date"}>
          <Calendar
            value={value}
            min={min}
            max={max}
            onChange={(v) => {
              onChange?.(v);
              close();
            }}
          />
        </div>
      )}
      {message && (
        <span id={`${fieldId}-msg`} className="ot-field__hint" role={error ? "alert" : undefined}>
          {message}
        </span>
      )}
    </div>
  );
}
