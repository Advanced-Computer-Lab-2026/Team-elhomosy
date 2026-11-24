import { useCallback, useRef, useState } from 'react';
import { Icon } from '../../../components/ui';
import { useDismiss } from '../../../hooks';
import '../../m04-students/students.css'; // the toolbar button style (.m04-tool), as on the Course Catalogue

/**
 * MODULE 8: one SINGLE-choice picker as a compact toolbar button: "Term  Winter 2026/2027 ▾" (muted label, bold
 * value). Same look as the Course Catalogue's quick filters (InlineChipFilter), but picking a value closes the menu.
 *   label, value, options: [{ value, label, hint? }], onChange(value)   (hint: muted text shown in the menu only, e.g. "current")
 * Keyboard: Enter / Space opens; ↑ ↓ move between the options; Enter picks; Escape closes.
 */
export default function InlinePicker({ label, value, options = [], onChange }) {
  const [open, setOpen] = useState(false);
  const ref = useRef(null);
  const buttonRef = useRef(null);
  const listRef = useRef(null);
  const close = useCallback(() => setOpen(false), []);
  useDismiss(ref, open, close);

  const current = options.find((o) => String(o.value) === String(value));
  const pick = (v) => {
    setOpen(false);
    buttonRef.current?.focus();
    if (String(v) !== String(value)) onChange(v);
  };
  const onListKey = (e) => {
    const items = [...(listRef.current?.querySelectorAll('[role="option"]') ?? [])];
    const i = items.indexOf(document.activeElement);
    if (e.key === 'ArrowDown' || e.key === 'ArrowUp') {
      e.preventDefault();
      const step = e.key === 'ArrowDown' ? 1 : -1;
      items[(i + step + items.length) % items.length]?.focus();
    }
    if (e.key === 'Escape') buttonRef.current?.focus();
  };

  return (
    <div className="ot-chipwrap" ref={ref}>
      <button
        ref={buttonRef}
        type="button"
        className="m04-tool m08-pick"
        aria-haspopup="listbox"
        aria-expanded={open}
        onClick={() => {
          setOpen((v) => !v);
          // focus the chosen option once the menu is drawn
          requestAnimationFrame(() => listRef.current?.querySelector('[aria-selected="true"], [role="option"]')?.focus());
        }}
      >
        <span className="m04-tool__label">{label}</span>
        <span className="m04-tool__value">{current?.label ?? '—'}</span>
        <Icon name="chevDown" size={14} />
      </button>
      {open && (
        <ul ref={listRef} className="ot-menu" role="listbox" aria-label={label} onKeyDown={onListKey}>
          {options.map((o) => {
            const on = String(o.value) === String(value);
            return (
              <li
                key={o.value}
                role="option"
                aria-selected={on}
                tabIndex={-1}
                className="ot-menu__item"
                onClick={() => pick(o.value)}
                onKeyDown={(e) => {
                  if (e.key === 'Enter' || e.key === ' ') {
                    e.preventDefault();
                    pick(o.value);
                  }
                }}
              >
                {o.label}
                {o.hint && <span className="ot-muted">{o.hint}</span>}
                {on && <Icon name="check" size={14} className="ot-menu__check" />}
              </li>
            );
          })}
        </ul>
      )}
    </div>
  );
}
