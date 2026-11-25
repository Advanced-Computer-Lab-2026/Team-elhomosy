import { useEffect, useId, useRef, useState } from 'react';
import { Icon } from '../../../components/ui';
import { useDismiss } from '../../../hooks';

/**
 * MODULE 10 (req 55): the "Term" dropdown of the Terms tab. Options are grouped by academic year, newest first; each
 * shows the term name and "GPA x · N h" (or "In progress · N h"). The selected one is highlighted; the list scrolls
 * when it is long.
 * Keyboard: Enter / Space / ArrowDown opens it, ArrowUp / ArrowDown move, Home / End jump, Enter / Space picks,
 * Escape closes. Roles: a button with aria-haspopup="listbox", a listbox, and options (aria-selected).
 *   groups: [{ year, options: [{ id, label, meta }] }]   value: the selected id   onChange(id)
 *   variant: 'field' (default, a labelled box) or 'heading' (the term name itself is the button, label kept for screen readers)
 */
export default function TermPicker({ groups, value, onChange, label = 'Term', variant = 'field' }) {
  const [open, setOpen] = useState(false);
  const flat = groups.flatMap((g) => g.options);
  const [active, setActive] = useState(Math.max(0, flat.findIndex((o) => o.id === value)));
  const wrapRef = useRef(null);
  const listRef = useRef(null);
  const buttonRef = useRef(null);
  const listId = useId();
  const selected = flat.find((o) => o.id === value);

  useDismiss(wrapRef, open, () => setOpen(false));

  // Opening starts on the selected term and keeps the active option in view while moving.
  useEffect(() => {
    if (open) setActive(Math.max(0, flat.findIndex((o) => o.id === value)));
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [open]);
  useEffect(() => {
    if (!open) return;
    listRef.current?.querySelector(`[data-index="${active}"]`)?.scrollIntoView({ block: 'nearest' });
    listRef.current?.focus();
  }, [open, active]);

  const pick = (i) => {
    onChange(flat[i].id);
    setOpen(false);
    buttonRef.current?.focus();
  };

  const onButtonKey = (e) => {
    if (['Enter', ' ', 'ArrowDown'].includes(e.key)) {
      e.preventDefault();
      setOpen(true);
    }
  };
  const onListKey = (e) => {
    const moves = { ArrowDown: active + 1, ArrowUp: active - 1, Home: 0, End: flat.length - 1 };
    if (e.key in moves) {
      e.preventDefault();
      setActive(Math.min(flat.length - 1, Math.max(0, moves[e.key])));
    } else if (e.key === 'Enter' || e.key === ' ') {
      e.preventDefault();
      pick(active);
    } else if (e.key === 'Escape' || e.key === 'Tab') {
      if (e.key === 'Escape') e.preventDefault();
      setOpen(false);
      buttonRef.current?.focus();
    }
  };

  let index = -1;
  return (
    <div className={variant === 'heading' ? 'm10-tp m10-tp--heading' : 'm10-tp'} ref={wrapRef}>
      <span className="m10-tp__label" id={`${listId}-label`}>
        {label}
      </span>
      <button
        ref={buttonRef}
        type="button"
        className="m10-tp__button"
        aria-haspopup="listbox"
        aria-expanded={open}
        aria-controls={listId}
        aria-labelledby={`${listId}-label ${listId}-value`}
        onClick={() => setOpen((v) => !v)}
        onKeyDown={onButtonKey}
      >
        <span id={`${listId}-value`} className="m10-tp__value">
          {selected?.label ?? 'Choose a term'}
        </span>
        <Icon name="chevDown" size={16} className={open ? 'm10-tp__chev is-open' : 'm10-tp__chev'} />
      </button>

      {open && (
        <ul
          ref={listRef}
          id={listId}
          className="m10-tp__list"
          role="listbox"
          tabIndex={-1}
          aria-labelledby={`${listId}-label`}
          aria-activedescendant={`${listId}-opt-${active}`}
          onKeyDown={onListKey}
        >
          {groups.map((g) => (
            <li key={g.year} role="presentation">
              <div className="m10-tp__group" role="presentation">
                {g.year}
              </div>
              <ul role="group" aria-label={g.year} className="m10-tp__options">
                {g.options.map((o) => {
                  index += 1;
                  const i = index;
                  const isSelected = o.id === value;
                  return (
                    <li
                      key={o.id}
                      id={`${listId}-opt-${i}`}
                      data-index={i}
                      role="option"
                      aria-selected={isSelected}
                      className={['m10-tp__option', isSelected && 'is-selected', i === active && 'is-active'].filter(Boolean).join(' ')}
                      onMouseEnter={() => setActive(i)}
                      onMouseDown={(e) => e.preventDefault()}
                      onClick={() => pick(i)}
                    >
                      <span className="m10-tp__name">{o.label}</span>
                      <span className="m10-tp__meta">{o.meta}</span>
                      {isSelected && <Icon name="check" size={15} className="m10-tp__check" />}
                    </li>
                  );
                })}
              </ul>
            </li>
          ))}
        </ul>
      )}
    </div>
  );
}
