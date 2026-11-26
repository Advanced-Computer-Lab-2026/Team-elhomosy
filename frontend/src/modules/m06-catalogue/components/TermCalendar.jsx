import { useEffect, useRef, useState } from 'react';
import { Icon } from '../../../components/ui';
import { MONTH_NAMES, WEEKDAYS, addMonths, dayMonthLong, dayNum, monthOf, monthWeeks } from '../termDates.js';

/**
 * Academic Terms: ONE month of the selected term (reqs 16, 17), built here (no calendar library).
 *   Title row   "December 2026" + one joined control "‹ | Today | ›" (the only arrows on the page).
 *   Grid        weeks Saturday -> Friday; a narrow first column "Week N" inside the teaching weeks.
 *   Day cells   deadline days: orange tint + bar + solid orange pills · term / teaching days: teal tint + bar + teal pills.
 *               Pills never wrap: each pill shows the full name when it fits the cell, else the short one, else (very
 *               narrow) a coloured dot + the short name; the full name is always in the title.
 *   Today       bold number, a 2px dark outline and a small "Today" tag.
 * props: model (termModel) · month { y, m } · onMonth({ y, m }) · today (a day) · flash (a day to highlight briefly)
 */

const WEEK_COL = 56; // the "Week N" column
const CELL_PAD = 20; // a day cell's side padding + the 4px bar
const PILL_PAD = 14; // a pill's side padding

/** The width of a pill's text in the page font (12px, 600), measured once per label. */
const widths = new Map();
let ctx = null;
function textWidth(text) {
  if (widths.has(text)) return widths.get(text);
  if (!ctx && typeof document !== 'undefined') ctx = document.createElement('canvas').getContext('2d');
  if (!ctx) return text.length * 7;
  ctx.font = `600 12px ${getComputedStyle(document.body).fontFamily}`;
  const w = Math.ceil(ctx.measureText(text).width);
  if (document.fonts?.status === 'loaded') widths.set(text, w); // remember only once DM Sans is in
  return w;
}

/** 'full' | 'short' | 'dot' for one event in a cell of this width */
function pillMode(e, cellWidth) {
  const room = cellWidth - CELL_PAD;
  if (textWidth(e.name) + PILL_PAD <= room) return 'full';
  if (textWidth(e.short) + PILL_PAD <= room) return 'short';
  return 'dot';
}

export default function TermCalendar({ model, month, onMonth, today, flash }) {
  const gridRef = useRef(null);
  const [cellWidth, setCellWidth] = useState(0);
  const [, setFontsReady] = useState(false);
  // measure again once the web font has loaded (the first measure may use the fallback font)
  useEffect(() => {
    let alive = true;
    document.fonts?.ready.then(() => alive && setFontsReady(true));
    return () => {
      alive = false;
    };
  }, []);

  // the pills' wording follows the real width of a cell (the sidebar can collapse, the window can shrink)
  useEffect(() => {
    const el = gridRef.current;
    if (!el) return undefined;
    const measure = () => setCellWidth((el.clientWidth - WEEK_COL) / 7);
    measure();
    if (typeof ResizeObserver === 'undefined') return undefined;
    const ro = new ResizeObserver(measure);
    ro.observe(el);
    return () => ro.disconnect();
  }, []);

  const prev = addMonths(month, -1);
  const next = addMonths(month, 1);
  const thisMonth = monthOf(today);
  const onThisMonth = thisMonth.y === month.y && thisMonth.m === month.m;
  const name = (mm) => `${MONTH_NAMES[mm.m]} ${mm.y}`;

  return (
    <section className="m06-cal" aria-labelledby="m06-cal-title">
      <div className="m06-cal__top">
        <h2 id="m06-cal-title" className="m06-cal__title" aria-live="polite">
          {MONTH_NAMES[month.m]} <span>{month.y}</span>
        </h2>
        <div className="m06-seg" role="group" aria-label="Change month">
          <button type="button" className="m06-seg__btn" aria-label={`Previous month, ${name(prev)}`} onClick={() => onMonth(prev)}>
            <Icon name="chevLeft" size={16} />
          </button>
          <button type="button" className="m06-seg__btn m06-seg__today" aria-label={`Go to this month, ${name(thisMonth)}`} aria-pressed={onThisMonth} onClick={() => onMonth(thisMonth)}>
            Today
          </button>
          <button type="button" className="m06-seg__btn" aria-label={`Next month, ${name(next)}`} onClick={() => onMonth(next)}>
            <Icon name="chevRight" size={16} />
          </button>
        </div>
      </div>

      <div ref={gridRef} className="m06-cal__grid" role="table" aria-label={name(month)}>
        <div className="m06-cal__row m06-cal__row--head" role="row">
          <span className="m06-cal__wk" role="columnheader">
            <span className="ot-sr-only">Teaching week</span>
          </span>
          {WEEKDAYS.map((d) => (
            <span key={d} className="m06-cal__dow" role="columnheader">
              {d}
            </span>
          ))}
        </div>

        {monthWeeks(month).map((w) => {
          const week = model.weekOf(w.sat);
          return (
            <div key={w.sat} className="m06-cal__row" role="row">
              <span className="m06-cal__wk" role="rowheader">
                {week ? `Week ${week}` : ''}
              </span>
              {w.days.map((t) => {
                const inMonth = monthOf(t).m === month.m;
                const events = inMonth ? model.byDay.get(t) ?? [] : [];
                const isToday = t === today;
                const kind = events.some((e) => e.kind === 'deadline') ? 'deadline' : events.length ? 'term' : null;
                const label = inMonth && (events.length || isToday) ? [dayMonthLong(t), ...events.map((e) => e.name), isToday ? 'today' : null].filter(Boolean).join(', ') : undefined;
                return (
                  <div
                    // a new flash remounts the cell, so the highlight restarts even on the same day
                    key={flash?.t === t ? `${t}-${flash.n}` : t}
                    role="cell"
                    aria-label={label}
                    className={[
                      'm06-day',
                      !inMonth && 'is-out',
                      kind && `is-${kind}`,
                      isToday && inMonth && 'is-today',
                      flash?.t === t && inMonth && 'is-flash',
                    ]
                      .filter(Boolean)
                      .join(' ')}
                  >
                    <span className="m06-day__top">
                      <span className="m06-day__num">{dayNum(t)}</span>
                      {isToday && inMonth && (
                        <span className="m06-day__today" aria-hidden="true">
                          Today
                        </span>
                      )}
                    </span>
                    {events.length > 0 && (
                      <span className="m06-day__events" aria-hidden="true">
                        {events.map((e) => {
                          const mode = cellWidth ? pillMode(e, cellWidth) : 'short';
                          return (
                            <span key={e.field} className={`m06-pill is-${e.kind}${mode === 'dot' ? ' is-dot' : ''}`} title={e.name}>
                              {mode === 'full' ? e.name : e.short}
                            </span>
                          );
                        })}
                      </span>
                    )}
                  </div>
                );
              })}
            </div>
          );
        })}
      </div>
    </section>
  );
}
