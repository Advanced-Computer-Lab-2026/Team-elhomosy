import { useEffect, useId, useRef, useState } from 'react';
import { Badge, Icon } from '../../../components/ui';
import { formatDay, formatFull, termStatus } from '../termUtils.js';

/**
 * Academic Terms: the Term dropdown, on the page title's line (no visible label; its name is "Term"). ONE control (no arrows): a 300px field with the term's name, a green "Current"
 * badge for the current term, a divider and a chevron. It opens a listbox of every term, newest first (name, dates,
 * status, a check on the selected one). Under the list: "Set … as current" when the selected term isn't current.
 * Keyboard (combobox pattern): ↓ / ↑ / Enter / Space open; in the list ↑ ↓ Home End move, Enter / Space pick,
 * Esc closes and returns to the field, Tab moves on (to "Set as current" when it is there).
 *   terms: newest first · selectedId · onSelect(term) · onSetCurrent() (optional)
 */
export default function TermPicker({ terms, selectedId, onSelect, onSetCurrent }) {
  const uid = useId();
  const labelId = `${uid}-label`;
  const listId = `${uid}-list`;
  const optId = (t) => `${uid}-opt-${t._id}`;
  const [open, setOpen] = useState(false);
  const [active, setActive] = useState(0);
  const btnRef = useRef(null);
  const listRef = useRef(null);
  const wrapRef = useRef(null);

  const selected = terms.find((t) => t._id === selectedId) ?? null;
  const showSetCurrent = Boolean(onSetCurrent && selected && !selected.isCurrent);

  // opening: start on the selected term, focus the list, close on a click outside
  useEffect(() => {
    if (!open) return undefined;
    setActive(Math.max(0, terms.findIndex((t) => t._id === selectedId)));
    listRef.current?.focus();
    const onDown = (e) => wrapRef.current && !wrapRef.current.contains(e.target) && setOpen(false);
    document.addEventListener('mousedown', onDown);
    return () => document.removeEventListener('mousedown', onDown);
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [open]);
  useEffect(() => {
    if (open) listRef.current?.querySelector(`[data-i="${active}"]`)?.scrollIntoView({ block: 'nearest' });
  }, [active, open]);

  const close = (refocus = true) => {
    setOpen(false);
    if (refocus) btnRef.current?.focus();
  };
  const pick = (t) => {
    if (t._id !== selectedId) onSelect(t);
    close();
  };
  const onFieldKey = (e) => {
    if (!open && ['ArrowDown', 'ArrowUp', 'Enter', ' '].includes(e.key)) {
      e.preventDefault();
      setOpen(true);
    }
  };
  const onListKey = (e) => {
    const last = terms.length - 1;
    const moves = { ArrowDown: Math.min(last, active + 1), ArrowUp: Math.max(0, active - 1), Home: 0, End: last };
    if (e.key in moves) {
      e.preventDefault();
      setActive(moves[e.key]);
    } else if (e.key === 'Enter' || e.key === ' ') {
      e.preventDefault();
      if (terms[active]) pick(terms[active]);
    } else if (e.key === 'Escape') {
      e.preventDefault();
      close();
    } else if (e.key === 'Tab' && !showSetCurrent) {
      setOpen(false);
    }
  };
  // focus left the whole control (Tab past "Set as current", or elsewhere): close without stealing focus back
  const onBlur = (e) => {
    if (open && wrapRef.current && !wrapRef.current.contains(e.relatedTarget)) close(false);
  };

  return (
    <div className="m06-tp" ref={wrapRef} onBlur={onBlur}>
      <span id={labelId} className="ot-sr-only">
        Term
      </span>
      <button
        ref={btnRef}
        type="button"
        role="combobox"
        className="m06-tp__field"
        aria-labelledby={`${labelId} ${uid}-value`}
        aria-haspopup="listbox"
        aria-expanded={open}
        aria-controls={listId}
        onClick={() => setOpen((v) => !v)}
        onKeyDown={onFieldKey}
      >
        <span id={`${uid}-value`} className="m06-tp__name">
          {selected?.name ?? 'Choose a term'}
        </span>
        {selected?.isCurrent && <Badge tone="success">Current</Badge>}
        <span className="m06-tp__divider" aria-hidden="true" />
        <Icon name="chevDown" size={16} />
      </button>

      {open && (
        <div className="m06-tp__pop">
          <ul
            ref={listRef}
            id={listId}
            className="m06-tp__list"
            role="listbox"
            tabIndex={-1}
            aria-labelledby={labelId}
            aria-activedescendant={terms[active] ? optId(terms[active]) : undefined}
            onKeyDown={onListKey}
          >
            {terms.map((t, i) => {
              const st = termStatus(t);
              return (
                <li
                  key={t._id}
                  id={optId(t)}
                  data-i={i}
                  role="option"
                  aria-selected={t._id === selectedId}
                  className={`m06-tp__opt${i === active ? ' is-active' : ''}`}
                  onMouseEnter={() => setActive(i)}
                  onClick={() => pick(t)}
                >
                  <span className="m06-tp__check" aria-hidden="true">
                    {t._id === selectedId && <Icon name="check" size={14} />}
                  </span>
                  <span className="m06-tp__opttext">
                    <strong>{t.name}</strong>
                    <span>{`${formatDay(t.termStart)} – ${formatFull(t.termEnd)}`}</span>
                  </span>
                  <Badge tone={st.tone}>{st.label}</Badge>
                </li>
              );
            })}
          </ul>
          {showSetCurrent && (
            <button
              type="button"
              className="m06-tp__action"
              onClick={() => {
                setOpen(false);
                onSetCurrent();
              }}
            >
              <Icon name="check" size={14} /> {`Set ${selected.name} as current`}
            </button>
          )}
        </div>
      )}
    </div>
  );
}
