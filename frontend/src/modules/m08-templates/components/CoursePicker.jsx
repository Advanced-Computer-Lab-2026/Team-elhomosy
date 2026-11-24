import { useCallback, useEffect, useId, useLayoutEffect, useMemo, useRef, useState } from 'react';
import { Button, Icon } from '../../../components/ui';
import { useDismiss } from '../../../hooks';

/**
 * MODULE 8 (req 28): "+ Add course" in the template editor. A searchable menu, exactly as wide as the left column,
 * right under the button (or above it when there is more room there inside the column), of the term's published
 * courses not added yet, one line each (code · name · "5 h"), in up to three sections:
 *   "For CS semester 7" · "Other published courses" · "Can't be added" (greyed, a short reason instead of the hours,
 *   the full reason as the tooltip)
 *   ed: useTemplateEditor state · forLabel: "CS semester 7" · onAdd(offeringId)
 * Keyboard (combobox): type to filter, ↑ ↓ move, Enter adds, Esc closes. A click outside closes it too.
 * While it is open the rest of the left column is blurred (not the week on the right).
 */
const MAX_HEIGHT = 320;

export default function CoursePicker({ ed, forLabel, onAdd, variant = 'secondary' }) {
  const [open, setOpen] = useState(false);
  const [query, setQuery] = useState('');
  const [active, setActive] = useState(0);
  const [place, setPlace] = useState({ up: false, max: MAX_HEIGHT });
  const wrapRef = useRef(null);
  const inputRef = useRef(null);
  const buttonRef = useRef(null);
  const listRef = useRef(null);
  const listId = useId();
  const close = useCallback(() => setOpen(false), []);
  useDismiss(wrapRef, open, close);

  const chosen = useMemo(() => new Set(ed.rows.map((r) => r.offering)), [ed.rows]);
  const q = query.trim().toLowerCase();
  const options = ed.offerings
    .filter((o) => !chosen.has(o._id))
    .filter((o) => !q || o.course.code.toLowerCase().includes(q) || o.course.name.toLowerCase().includes(q))
    .map((o) => ({ o, short: ed.addBlockedShort(o), full: ed.addBlockedReason(o) }));
  const sections = [
    { title: `For ${forLabel}`, items: options.filter((x) => !x.short && x.o.eligible) },
    { title: 'Other published courses', items: options.filter((x) => !x.short && !x.o.eligible) },
    { title: "Can't be added", items: options.filter((x) => x.short), off: true },
  ].filter((s) => s.items.length > 0);
  const pickable = sections.filter((s) => !s.off).flatMap((s) => s.items);

  useEffect(() => setActive(0), [q, open]);

  // Open downwards inside the scrolling left column when it fits; otherwise upwards when there is more room there.
  useLayoutEffect(() => {
    if (!open) return;
    const button = buttonRef.current?.getBoundingClientRect();
    const column = wrapRef.current?.closest('.m08-ed-pick')?.getBoundingClientRect();
    if (!button || !column) return;
    const below = column.bottom - button.bottom - 12;
    const above = button.top - column.top - 12;
    const up = below < MAX_HEIGHT && above > below;
    setPlace({ up, max: Math.max(160, Math.min(MAX_HEIGHT, up ? above : below)) });
    requestAnimationFrame(() => inputRef.current?.focus());
  }, [open]);

  // While the menu is open, the rest of the left column (the courses behind it) is blurred; the week stays sharp.
  useEffect(() => {
    if (!open) return undefined;
    const column = wrapRef.current?.closest('.m08-ed-pick');
    column?.classList.add('is-picking');
    return () => column?.classList.remove('is-picking');
  }, [open]);

  // keep the highlighted option in view while arrowing
  useEffect(() => {
    listRef.current?.querySelector('.is-active')?.scrollIntoView({ block: 'nearest' });
  }, [active]);

  const add = (id) => {
    onAdd(id);
    setOpen(false);
    setQuery('');
    buttonRef.current?.focus();
  };
  const onKey = (e) => {
    if (e.key === 'ArrowDown' || e.key === 'ArrowUp') {
      e.preventDefault();
      if (pickable.length) setActive((i) => (i + (e.key === 'ArrowDown' ? 1 : -1) + pickable.length) % pickable.length);
    } else if (e.key === 'Enter') {
      e.preventDefault();
      if (pickable[active]) add(pickable[active].o._id);
    } else if (e.key === 'Escape') {
      e.stopPropagation();
      setOpen(false);
      buttonRef.current?.focus();
    }
  };
  const activeKey = pickable[active] ? `${listId}-${pickable[active].o._id}` : undefined;

  let emptyText = '';
  if (sections.length === 0) {
    emptyText = q ? `No courses match '${query.trim()}'` : ed.offerings.length === 0 ? 'No published courses in this term yet' : 'Every published course is already added';
  }

  return (
    <div className="m08-cp" ref={wrapRef}>
      <Button ref={buttonRef} variant={variant} icon="plus" aria-haspopup="listbox" aria-expanded={open} onClick={() => setOpen((v) => !v)} disabled={ed.loading && ed.offerings.length === 0}>
        Add course
      </Button>
      {open && (
        <div className={`m08-cp__pop${place.up ? ' is-up' : ''}`} style={{ maxHeight: place.max }}>
          <div className="m08-cp__search">
            <Icon name="search" size={15} />
            <input
              ref={inputRef}
              type="text"
              role="combobox"
              aria-expanded="true"
              aria-controls={listId}
              aria-activedescendant={activeKey}
              aria-label="Search courses"
              placeholder="Search code or name"
              value={query}
              onChange={(e) => setQuery(e.target.value)}
              onKeyDown={onKey}
            />
          </div>
          <ul className="m08-cp__list" id={listId} ref={listRef} role="listbox" aria-label="Published courses">
            {emptyText && (
              <li className="m08-cp__none" role="presentation">
                {emptyText}
              </li>
            )}
            {sections.map((sec) => (
              <li key={sec.title} role="presentation">
                <span className="m08-cp__group">{sec.title}</span>
                <ul role="presentation">
                  {sec.items.map(({ o, short, full }) => {
                    const key = `${listId}-${o._id}`;
                    const on = key === activeKey;
                    return (
                      <li
                        key={o._id}
                        id={key}
                        role="option"
                        aria-selected={on}
                        aria-disabled={sec.off || undefined}
                        className={`m08-cp__opt${on ? ' is-active' : ''}${sec.off ? ' is-off' : ''}`}
                        title={sec.off ? `${o.course.code} ${o.course.name}: ${full}` : `${o.course.code} ${o.course.name}`}
                        onMouseDown={(e) => e.preventDefault()} // keep the focus in the search box
                        onClick={() => !sec.off && add(o._id)}
                      >
                        <strong className="ot-mono m08-cp__code">{o.course.code}</strong>
                        <span className="m08-cp__name">{o.course.name}</span>
                        <span className="m08-cp__h">{sec.off ? short : `${o.course.creditHours} h`}</span>
                      </li>
                    );
                  })}
                </ul>
              </li>
            ))}
          </ul>
        </div>
      )}
    </div>
  );
}
