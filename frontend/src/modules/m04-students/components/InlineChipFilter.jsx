import { useCallback, useRef, useState } from 'react';
import { Icon } from '../../../components/ui';
import { useDismiss } from '../../../hooks';

/**
 * MODULE 4: one filter as a toolbar control next to the search: "Student type: Any ▾" (or the chosen values).
 * It opens a checkbox menu (multi-select) built from the shared .ot-menu styles. Same height, border and radius as
 * the other toolbar controls. Used for the Students page's Student type and Advisor filters.
 *   def:      { id, label, options: [string | { value, label }] }
 *   selected: the chosen values (array)          onChange(values): the new array ([] = Any)
 *   listAll (optional):   show every chosen value ("9, 10") instead of "9 +1"
 *   className (optional): extra class on the button (e.g. another page's highlight)
 * Also used by the Course Catalogue (Module 6) for its Semester and Major filters.
 */
const optionOf = (o) => (typeof o === 'string' ? { value: o, label: o } : o);

export default function InlineChipFilter({ def, selected = [], onChange, listAll = false, className }) {
  const [open, setOpen] = useState(false);
  const ref = useRef(null);
  const close = useCallback(() => setOpen(false), []);
  useDismiss(ref, open, close);

  const options = (def.options ?? []).map(optionOf);
  const labelOf = (v) => options.find((o) => o.value === v)?.label ?? v;
  const valueLabel =
    selected.length === 0
      ? 'Any'
      : listAll
        ? options.filter((o) => selected.includes(o.value)).map((o) => o.label).join(', ') || selected.join(', ')
        : selected.length > 1
          ? `${labelOf(selected[0])} +${selected.length - 1}`
          : labelOf(selected[0]);
  const toggle = (value) => onChange(selected.includes(value) ? selected.filter((v) => v !== value) : [...selected, value]);

  return (
    <div className="ot-chipwrap" ref={open ? ref : undefined}>
      <button
        type="button"
        className={`m04-tool${selected.length ? ' is-on' : ''}${className ? ` ${className}` : ''}`}
        aria-haspopup="listbox"
        aria-expanded={open}
        onClick={() => setOpen((v) => !v)}
      >
        <span className="m04-tool__label">{def.label}</span>
        <span className="m04-tool__value">{valueLabel}</span>
        <Icon name="chevDown" size={14} />
      </button>
      {open && (
        <ul className="ot-menu" role="listbox" aria-label={def.label} aria-multiselectable="true">
          <li className="ot-menu__head" role="presentation">
            {def.label}
            {selected.length > 0 && (
              <button type="button" onClick={() => onChange([])}>
                Any
              </button>
            )}
          </li>
          {options.length === 0 && (
            <li className="ot-menu__item" role="presentation" style={{ cursor: 'default', color: 'var(--muted)' }}>
              No options
            </li>
          )}
          {options.map((o) => {
            const on = selected.includes(o.value);
            return (
              <li
                key={o.value}
                role="option"
                aria-selected={on}
                tabIndex={0}
                className="ot-menu__item"
                onClick={() => toggle(o.value)}
                onKeyDown={(e) => {
                  if (e.key === 'Enter' || e.key === ' ') {
                    e.preventDefault();
                    toggle(o.value);
                  }
                }}
              >
                <input type="checkbox" checked={on} readOnly tabIndex={-1} style={{ accentColor: 'var(--primary)' }} />
                {o.label}
              </li>
            );
          })}
        </ul>
      )}
    </div>
  );
}
