import { useCallback, useMemo, useRef, useState } from 'react';
import { FilterChip, Icon } from '../../../components/ui';
import { useDismiss } from '../../../hooks';

/**
 * A "Submitted" filter chip that matches the FilterBar chips and opens a date-range picker:
 * quick presets on the left, a month calendar on the right (the GUC week starts on Saturday).
 * Click a first day, then a last day: the range applies at once (a day can be both ends).
 *   value:    { from: 'YYYY-MM-DD' | '', to: 'YYYY-MM-DD' | '' }   (local calendar days, both included)
 *   onChange: ({ from, to }) => void
 */

const WEEKDAYS = ['Sa', 'Su', 'Mo', 'Tu', 'We', 'Th', 'Fr'];
const pad = (n) => String(n).padStart(2, '0');
const toKey = (d) => `${d.getFullYear()}-${pad(d.getMonth() + 1)}-${pad(d.getDate())}`;
const fromKey = (k) => {
  const [y, m, d] = k.split('-').map(Number);
  return new Date(y, m - 1, d);
};
const addDays = (d, n) => new Date(d.getFullYear(), d.getMonth(), d.getDate() + n);
const short = (k) => fromKey(k).toLocaleDateString('en-GB', { day: 'numeric', month: 'short' });
const long = (k) => fromKey(k).toLocaleDateString('en-GB', { day: 'numeric', month: 'short', year: 'numeric' , timeZone: 'Africa/Cairo' });

function presets(today) {
  const t = toKey(today);
  return [
    { label: 'Today', from: t, to: t },
    { label: 'Yesterday', from: toKey(addDays(today, -1)), to: toKey(addDays(today, -1)) },
    { label: 'Last 7 days', from: toKey(addDays(today, -6)), to: t },
    { label: 'Last 30 days', from: toKey(addDays(today, -29)), to: t },
    { label: 'This month', from: toKey(new Date(today.getFullYear(), today.getMonth(), 1)), to: t },
  ];
}

/** "1 Nov – 4 Nov 2026", "1 Nov 2026", "From 1 Nov 2026" or "Until 4 Nov 2026". */
function rangeLabel(from, to) {
  if (from && to) return from === to ? long(from) : `${short(from)} – ${long(to)}`;
  if (from) return `From ${long(from)}`;
  return `Until ${long(to)}`;
}

export default function DateRangeFilter({ label = 'Submitted', value, onChange }) {
  const { from = '', to = '' } = value ?? {};
  const today = useMemo(() => new Date(), []);
  const todayKey = toKey(today);
  const [open, setOpen] = useState(false);
  const [month, setMonth] = useState(() => (from ? fromKey(from) : today));
  const [start, setStart] = useState(null); // first click of a new range
  const [hover, setHover] = useState(null);
  const ref = useRef(null);

  const close = useCallback(() => {
    setOpen(false);
    setStart(null);
    setHover(null);
  }, []);
  useDismiss(ref, open, close);

  const apply = (next) => {
    onChange(next);
    close();
  };

  const pickDay = (key) => {
    if (!start) {
      setStart(key);
      return;
    }
    apply(key < start ? { from: key, to: start } : { from: start, to: key });
  };

  // The range drawn on the calendar: the one being picked (start + hover), or the applied one.
  const [lo, hi] = start ? [start, hover ?? start].sort() : [from, to];

  const first = new Date(month.getFullYear(), month.getMonth(), 1);
  const offset = (first.getDay() + 1) % 7; // Saturday-first week
  const days = Array.from({ length: 42 }, (_, i) => addDays(first, i - offset));
  const monthTitle = first.toLocaleDateString('en-GB', { month: 'long', year: 'numeric' , timeZone: 'Africa/Cairo' });
  const shiftMonth = (n) => setMonth(new Date(month.getFullYear(), month.getMonth() + n, 1));

  return (
    <div className="ot-chipwrap" ref={open ? ref : undefined}>
      <FilterChip
        label={label}
        active={Boolean(from || to)}
        valueLabel={from || to ? rangeLabel(from, to) : ''}
        expanded={open}
        onClick={() => (open ? close() : (setMonth(from ? fromKey(from) : today), setOpen(true)))}
        onClear={() => apply({ from: '', to: '' })}
      />
      {open && (
        <div className="m05-drp" role="dialog" aria-label={`${label} date range`}>
          <ul className="m05-drp__presets">
            {presets(today).map((p) => {
              const on = p.from === from && p.to === to;
              return (
                <li key={p.label}>
                  <button type="button" className={`m05-drp__preset${on ? ' is-on' : ''}`} onClick={() => apply({ from: p.from, to: p.to })}>
                    {p.label}
                    {on && <Icon name="check" size={14} />}
                  </button>
                </li>
              );
            })}
          </ul>

          <div className="m05-drp__cal">
            <div className="m05-drp__head">
              <button type="button" className="m05-drp__nav" aria-label="Previous month" onClick={() => shiftMonth(-1)}>
                <Icon name="chevLeft" size={16} />
              </button>
              <span className="m05-drp__title">{monthTitle}</span>
              <button type="button" className="m05-drp__nav" aria-label="Next month" onClick={() => shiftMonth(1)}>
                <Icon name="chevRight" size={16} />
              </button>
            </div>

            <div className="m05-drp__grid" role="grid" onMouseLeave={() => setHover(null)}>
              {WEEKDAYS.map((w) => (
                <span key={w} className="m05-drp__wd">
                  {w}
                </span>
              ))}
              {days.map((d) => {
                const key = toKey(d);
                const outside = d.getMonth() !== month.getMonth();
                const future = key > todayKey; // nothing can be submitted in the future
                const inRange = lo && hi && key >= lo && key <= hi;
                const isEdge = key === lo || key === hi;
                const cls = [
                  'm05-drp__day',
                  outside && 'is-outside',
                  inRange && 'is-range',
                  inRange && isEdge && 'is-edge',
                  key === lo && 'is-start',
                  key === hi && 'is-end',
                  key === todayKey && 'is-today',
                ]
                  .filter(Boolean)
                  .join(' ');
                return (
                  <button
                    key={key}
                    type="button"
                    className={cls}
                    disabled={future}
                    aria-label={long(key)}
                    aria-pressed={Boolean(inRange)}
                    onClick={() => pickDay(key)}
                    onMouseEnter={() => start && setHover(key)}
                  >
                    {d.getDate()}
                  </button>
                );
              })}
            </div>

            <div className="m05-drp__foot">
              <span className="ot-muted">{start ? 'Now pick the last day' : from || to ? rangeLabel(from, to) : 'Pick the first day'}</span>
              {(from || to || start) && (
                <button type="button" className="m05-drp__clear" onClick={() => apply({ from: '', to: '' })}>
                  Clear
                </button>
              )}
            </div>
          </div>
        </div>
      )}
    </div>
  );
}
