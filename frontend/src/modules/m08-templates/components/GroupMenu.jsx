import { useCallback, useEffect, useRef, useState } from 'react';
import { Button } from '../../../components/ui';
import { useDismiss } from '../../../hooks';

/**
 * MODULE 8 (req 30): a row's "Put in group ▾" / "Move ▾" button on the Study groups page, with a small menu of this
 * major + semester's study groups ("5CS1 · 1 student"). Picking one assigns right away.
 * The menu is fixed to the window (the table scrolls sideways and would clip it).
 *   label, groups: [{ id, label, disabled?, note? (text or a node, e.g. a skeleton) }], onPick(id), onOpen(), disabled, loading
 *   (a disabled group, e.g. a full one, stays listed, greyed, with its note: "Full"). The menu scrolls after 8 groups.
 * Keyboard: Enter / Space / ↓ opens and focuses the first group; ↑ ↓ move; Enter picks; Esc closes.
 */
export default function GroupMenu({ label, groups, onPick, onOpen, disabled = false, loading = false, ariaLabel }) {
  const [open, setOpen] = useState(false);
  const [pos, setPos] = useState(null);
  const wrapRef = useRef(null);
  const buttonRef = useRef(null);
  const listRef = useRef(null);
  const close = useCallback(() => setOpen(false), []);
  useDismiss(wrapRef, open, close);

  // the window scrolls or resizes: the fixed menu would drift, so it closes
  useEffect(() => {
    if (!open) return undefined;
    window.addEventListener('scroll', close, true);
    window.addEventListener('resize', close);
    return () => {
      window.removeEventListener('scroll', close, true);
      window.removeEventListener('resize', close);
    };
  }, [open, close]);

  const openMenu = () => {
    const r = buttonRef.current.getBoundingClientRect();
    // as wide as the button at least; above the button when there isn't room below it
    const height = Math.min(8, Math.max(1, groups.length)) * 38 + 14; // it scrolls after 8 groups
    const below = window.innerHeight - r.bottom - 12;
    const top = below < height && r.top > below ? Math.max(8, r.top - 6 - height) : r.bottom + 6;
    setPos({ top, right: window.innerWidth - r.right, width: r.width });
    setOpen(true);
    onOpen?.(); // the page can load what the menu shows (the seats left) now
    requestAnimationFrame(() => listRef.current?.querySelector('[role="menuitem"]:not([aria-disabled="true"])')?.focus());
  };
  const pick = (id) => {
    setOpen(false);
    buttonRef.current?.focus();
    onPick(id);
  };
  const onListKey = (e) => {
    const items = [...(listRef.current?.querySelectorAll('[role="menuitem"]:not([aria-disabled="true"])') ?? [])];
    const i = items.indexOf(document.activeElement);
    if (e.key === 'ArrowDown' || e.key === 'ArrowUp') {
      e.preventDefault();
      items[(i + (e.key === 'ArrowDown' ? 1 : -1) + items.length) % items.length]?.focus();
    } else if (e.key === 'Escape') {
      e.stopPropagation();
      setOpen(false);
      buttonRef.current?.focus();
    } else if (e.key === 'Tab') {
      setOpen(false);
    }
  };

  return (
    <div className="m08-sg-menuwrap" ref={wrapRef}>
      <Button
        ref={buttonRef}
        variant="secondary"
        iconRight="chevDown"
        className="m08-sg-action"
        aria-haspopup="menu"
        aria-expanded={open}
        aria-label={ariaLabel}
        disabled={disabled}
        loading={loading}
        onClick={() => (open ? setOpen(false) : openMenu())}
        onKeyDown={(e) => {
          if (e.key === 'ArrowDown' && !open) {
            e.preventDefault();
            openMenu();
          }
        }}
      >
        {label}
      </Button>
      {open && pos && (
        <ul ref={listRef} className="ot-menu m08-sg-menu" role="menu" aria-label={ariaLabel ?? label} style={{ position: 'fixed', top: pos.top, right: pos.right, left: 'auto', minWidth: Math.max(180, pos.width), width: 'max-content', maxWidth: 'calc(100vw - 32px)', maxHeight: 8 * 38 + 14, overflowY: 'auto' }} onKeyDown={onListKey}>
          {groups.length === 0 && (
            <li className="ot-menu__item" role="presentation" style={{ cursor: 'default', color: 'var(--muted)' }}>
              No other group
            </li>
          )}
          {groups.map((g) => (
            <li
              key={g.id}
              role="menuitem"
              tabIndex={-1}
              aria-disabled={g.disabled || undefined}
              className={`ot-menu__item m08-sg-menu__item${g.disabled ? ' is-disabled' : ''}`}
              onClick={() => !g.disabled && pick(g.id)}
              onKeyDown={(e) => {
                if ((e.key === 'Enter' || e.key === ' ') && !g.disabled) {
                  e.preventDefault();
                  pick(g.id);
                }
              }}
            >
              <span>{g.label}</span>
              {g.note && <span className="m08-sg-menu__note">{g.note}</span>}
            </li>
          ))}
        </ul>
      )}
    </div>
  );
}
