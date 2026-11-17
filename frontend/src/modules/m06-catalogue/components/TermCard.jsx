import { useCallback, useEffect, useRef, useState } from 'react';
import { Badge, Icon } from '../../../components/ui';
import { useDismiss } from '../../../hooks';
import { formatDay, formatFull, termStatus } from '../termUtils.js';

/**
 * Academic Terms strip (Module 6): one compact pill per term: name, short date range ("12 Sep – 31 Jan 2027"),
 * status chip (Current / Upcoming / Closed). The selected one is highlighted.
 */
export default function TermCard({ term, selected, onSelect }) {
  const status = termStatus(term);
  return (
    <button type="button" className={`m06-term-pill${selected ? ' is-selected' : ''}`} onClick={onSelect} aria-pressed={selected}>
      <span className="m06-term-pill__text">
        <span className="m06-term-pill__name">{term.name}</span>
        <span className="m06-term-pill__dates">
          {formatDay(term.termStart)} – {formatFull(term.termEnd)}
        </span>
      </span>
      <Badge tone={status.tone} dot>
        {status.label}
      </Badge>
    </button>
  );
}

/**
 * The "More" pill: the older terms (beyond the newest five) in a dropdown, so the strip never wraps.
 * When the selected term is one of them, the pill shows its name and is highlighted.
 */
export function MoreTerms({ terms, selectedId, onSelect }) {
  const [open, setOpen] = useState(false);
  const [pos, setPos] = useState(null); // the menu is position: fixed, so the scrolling strip can't clip it
  const ref = useRef(null);
  const buttonRef = useRef(null);
  const close = useCallback(() => setOpen(false), []);
  useDismiss(ref, open, close);
  const selected = terms.find((t) => t._id === selectedId);

  // Scrolling or resizing would move the pill away from its menu: just close it.
  useEffect(() => {
    if (!open) return undefined;
    window.addEventListener('resize', close);
    window.addEventListener('scroll', close, true);
    return () => {
      window.removeEventListener('resize', close);
      window.removeEventListener('scroll', close, true);
    };
  }, [open, close]);

  const toggle = () => {
    if (open) return close();
    const r = buttonRef.current.getBoundingClientRect();
    setPos({ top: r.bottom + 6, left: Math.max(8, Math.min(r.left, window.innerWidth - 320)) });
    setOpen(true);
  };

  return (
    <div className="m06-term-more" ref={ref}>
      <button
        ref={buttonRef}
        type="button"
        className={`m06-term-pill m06-term-pill--more${selected ? ' is-selected' : ''}`}
        aria-haspopup="listbox"
        aria-expanded={open}
        onClick={toggle}
      >
        <span className="m06-term-pill__name">{selected ? selected.name : `More (${terms.length})`}</span>
        <Icon name="chevDown" size={14} />
      </button>
      {open && (
        <ul className="ot-menu m06-term-more__menu" role="listbox" aria-label="Older terms" style={pos ? { top: pos.top, left: pos.left } : undefined}>
          {terms.map((t) => {
            const status = termStatus(t);
            return (
              <li
                key={t._id}
                role="option"
                aria-selected={t._id === selectedId}
                tabIndex={0}
                className="ot-menu__item m06-term-more__item"
                onClick={() => {
                  onSelect(t);
                  close();
                }}
                onKeyDown={(e) => {
                  if (e.key === 'Enter' || e.key === ' ') {
                    e.preventDefault();
                    onSelect(t);
                    close();
                  }
                }}
              >
                <span className="m06-term-pill__text">
                  <span className="m06-term-pill__name">{t.name}</span>
                  <span className="m06-term-pill__dates">
                    {formatDay(t.termStart)} – {formatFull(t.termEnd)}
                  </span>
                </span>
                <Badge tone={status.tone} dot>
                  {status.label}
                </Badge>
              </li>
            );
          })}
        </ul>
      )}
    </div>
  );
}
