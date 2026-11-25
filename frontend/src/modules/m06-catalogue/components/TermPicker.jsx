import { useEffect, useRef, useState } from 'react';
import { Badge, Icon, IconButton } from '../../../components/ui';
import { formatDay, formatFull, termStatus } from '../termUtils.js';

/**
 * Academic Terms: the term PICKER. "‹" (older) · the selected term (name + Current / Closed / Upcoming + ▾) · "›" (newer).
 * The button opens a listbox grouped Current / Upcoming / Earlier (name, dates, status, a check on the selected
 * one) with "+ New term" at the bottom. Keyboard: ↑ ↓ to move, Enter to pick, Esc to close.
 *   terms: newest first · selectedId · onSelect(term) · onNew()
 */
export default function TermPicker({ terms, selectedId, onSelect, onNew }) {
  const [open, setOpen] = useState(false);
  const [active, setActive] = useState(0);
  const btnRef = useRef(null);
  const listRef = useRef(null);
  const wrapRef = useRef(null);

  const index = terms.findIndex((t) => t._id === selectedId);
  const selected = terms[index] ?? null;
  const older = index >= 0 ? terms[index + 1] : null;
  const newer = index > 0 ? terms[index - 1] : null;

  // the listbox's order: Current, Upcoming, Earlier (each newest first)
  const groups = [
    { label: 'Current', items: terms.filter((t) => t.isCurrent) },
    { label: 'Upcoming', items: terms.filter((t) => !t.isCurrent && termStatus(t).label === 'Upcoming') },
    { label: 'Earlier', items: terms.filter((t) => !t.isCurrent && termStatus(t).label === 'Closed') },
  ].filter((g) => g.items.length);
  const flat = groups.flatMap((g) => g.items);

  useEffect(() => {
    if (!open) return undefined;
    setActive(Math.max(0, flat.findIndex((t) => t._id === selectedId)));
    listRef.current?.focus();
    const onDown = (e) => wrapRef.current && !wrapRef.current.contains(e.target) && setOpen(false);
    document.addEventListener('mousedown', onDown);
    return () => document.removeEventListener('mousedown', onDown);
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [open]);
  useEffect(() => {
    if (open) listRef.current?.querySelector(`[data-i="${active}"]`)?.scrollIntoView({ block: 'nearest' });
  }, [active, open]);

  const close = () => {
    setOpen(false);
    btnRef.current?.focus();
  };
  const pick = (t) => {
    onSelect(t);
    close();
  };
  const onKey = (e) => {
    if (e.key === 'ArrowDown') {
      e.preventDefault();
      setActive((a) => Math.min(flat.length - 1, a + 1));
    } else if (e.key === 'ArrowUp') {
      e.preventDefault();
      setActive((a) => Math.max(0, a - 1));
    } else if (e.key === 'Home') {
      e.preventDefault();
      setActive(0);
    } else if (e.key === 'End') {
      e.preventDefault();
      setActive(flat.length - 1);
    } else if (e.key === 'Enter' || e.key === ' ') {
      e.preventDefault();
      if (flat[active]) pick(flat[active]);
    } else if (e.key === 'Escape') {
      e.preventDefault();
      close();
    } else if (e.key === 'Tab') setOpen(false);
  };

  const status = selected ? termStatus(selected) : null;
  let i = -1;
  return (
    <div className="m06-picker" ref={wrapRef}>
      <IconButton icon="chevLeft" label={older ? `Previous term: ${older.name}` : 'No earlier term'} disabled={!older} onClick={() => older && onSelect(older)} />
      <button
        ref={btnRef}
        type="button"
        className="m06-picker__btn"
        aria-haspopup="listbox"
        aria-expanded={open}
        onClick={() => setOpen((v) => !v)}
        onKeyDown={(e) => {
          if (e.key === 'ArrowDown' && !open) {
            e.preventDefault();
            setOpen(true);
          }
        }}
      >
        <span className="m06-picker__name">{selected?.name ?? 'Choose a term'}</span>
        {status && <Badge tone={status.tone}>{status.label}</Badge>}
        <Icon name="chevDown" size={15} />
      </button>
      <IconButton icon="chevRight" label={newer ? `Next term: ${newer.name}` : 'No later term'} disabled={!newer} onClick={() => newer && onSelect(newer)} />

      {open && (
        <div className="m06-picker__pop">
          <ul
            ref={listRef}
            className="m06-picker__list"
            role="listbox"
            tabIndex={-1}
            aria-label="Academic terms"
            aria-activedescendant={flat[active] ? `m06-term-opt-${flat[active]._id}` : undefined}
            onKeyDown={onKey}
          >
            {groups.map((g) => (
              <li key={g.label} role="presentation">
                <span className="m06-picker__group" id={`m06-term-g-${g.label}`}>
                  {g.label}
                </span>
                <ul role="group" aria-labelledby={`m06-term-g-${g.label}`}>
                  {g.items.map((t) => {
                    i += 1;
                    const n = i;
                    const st = termStatus(t);
                    return (
                      <li
                        key={t._id}
                        id={`m06-term-opt-${t._id}`}
                        data-i={n}
                        role="option"
                        aria-selected={t._id === selectedId}
                        className={`m06-picker__opt${n === active ? ' is-active' : ''}`}
                        onMouseEnter={() => setActive(n)}
                        onClick={() => pick(t)}
                      >
                        <span className="m06-picker__check" aria-hidden="true">
                          {t._id === selectedId && <Icon name="check" size={14} />}
                        </span>
                        <span className="m06-picker__opttext">
                          <strong>{t.name}</strong>
                          <span>{`${formatDay(t.termStart)} – ${formatFull(t.termEnd)}`}</span>
                        </span>
                        <Badge tone={st.tone}>{st.label}</Badge>
                      </li>
                    );
                  })}
                </ul>
              </li>
            ))}
          </ul>
          <button
            type="button"
            className="m06-picker__new"
            onClick={() => {
              setOpen(false);
              onNew();
            }}
          >
            <Icon name="plus" size={14} /> New term
          </button>
        </div>
      )}
    </div>
  );
}
