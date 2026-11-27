import { useCallback, useEffect, useId, useLayoutEffect, useRef, useState } from "react";
import { createPortal } from "react-dom";
import Icon from "./Icon";
import useControllable from "../../hooks/useControllable";

const normalize = (o) => (typeof o === "string" ? { value: o, label: o } : o);

/**
 * Dropdown for picking ONE value in a form or toolbar.
 * To narrow a list, use <FilterBar> chips instead, never Select above a table.
 *
 * <Select label="Season" options={["Winter", "Spring", "Summer"]} value={season} onChange={setSeason} />
 * options: strings or { value, label }.
 * Keyboard: Enter/Space/ArrowDown opens, arrows move, Enter picks, Escape closes.
 * The list is drawn in a portal over the page (position: fixed, flips above when there is no room below), so a Select
 * inside a pop-up or a scrolling panel is never clipped by it.
 * error: red border + the message under the field (same as TextField).
 * menuHeight (optional, default 260): the list's tallest height in px before it scrolls (still never taller than the screen).
 */
export default function Select({ label, options = [], value, defaultValue, onChange, placeholder = "Select…", icon, width, disabled, name, id, error, menuHeight = 260 }) {
  const opts = options.map(normalize);
  const [current, setCurrent] = useControllable(value, defaultValue, onChange);
  const [open, setOpen] = useState(false);
  const [active, setActive] = useState(0);
  const rootRef = useRef(null);
  const triggerRef = useRef(null);
  const autoId = useId();
  const triggerId = id ?? autoId;
  const listId = `${triggerId}-list`;

  const menuRef = useRef(null);
  const [pos, setPos] = useState(null); // { left, width, top } or { left, width, bottom }, in viewport pixels

  const close = useCallback(() => setOpen(false), []);
  // closes on a click outside the field AND its list (the list lives in a portal), and on Escape
  useEffect(() => {
    if (!open) return undefined;
    const onDown = (e) => {
      if (!rootRef.current?.contains(e.target) && !menuRef.current?.contains(e.target)) close();
    };
    const onKey = (e) => e.key === "Escape" && close();
    document.addEventListener("mousedown", onDown);
    document.addEventListener("keydown", onKey);
    return () => {
      document.removeEventListener("mousedown", onDown);
      document.removeEventListener("keydown", onKey);
    };
  }, [open, close]);

  // place the list under the field (above it when the room below is too small); follow scrolling and resizing
  useLayoutEffect(() => {
    if (!open) return undefined;
    const place = () => {
      const r = triggerRef.current?.getBoundingClientRect();
      if (!r) return;
      const below = window.innerHeight - r.bottom;
      const flip = below < 220 && r.top > below;
      setPos(flip ? { left: r.left, width: r.width, bottom: window.innerHeight - r.top + 6, maxHeight: Math.min(menuHeight, r.top - 12) } : { left: r.left, width: r.width, top: r.bottom + 6, maxHeight: Math.min(menuHeight, below - 12) });
    };
    place();
    window.addEventListener("resize", place);
    window.addEventListener("scroll", place, true);
    return () => {
      window.removeEventListener("resize", place);
      window.removeEventListener("scroll", place, true);
    };
  }, [open, menuHeight]);

  const selected = opts.find((o) => o.value === current);

  const openMenu = () => {
    if (disabled) return;
    setActive(Math.max(0, opts.findIndex((o) => o.value === current)));
    setOpen(true);
  };
  const choose = (o) => {
    setCurrent(o.value);
    setOpen(false);
    triggerRef.current?.focus();
  };
  const onKeyDown = (e) => {
    if (!open && ["Enter", " ", "ArrowDown"].includes(e.key)) {
      e.preventDefault();
      openMenu();
      return;
    }
    if (!open) return;
    if (e.key === "ArrowDown") { e.preventDefault(); setActive((i) => Math.min(opts.length - 1, i + 1)); }
    if (e.key === "ArrowUp") { e.preventDefault(); setActive((i) => Math.max(0, i - 1)); }
    if (e.key === "Enter" || e.key === " ") { e.preventDefault(); if (opts[active]) choose(opts[active]); }
    if (e.key === "Tab") setOpen(false);
  };

  return (
    <div className={error ? "ot-field ot-field--error" : "ot-field"} style={width ? { width, flex: "none" } : undefined} ref={rootRef}>
      {label && <label htmlFor={triggerId}>{label}</label>}
      <div className="ot-select">
        <button
          ref={triggerRef}
          id={triggerId}
          type="button"
          className="ot-select__trigger"
          aria-haspopup="listbox"
          aria-expanded={open}
          aria-controls={open ? listId : undefined}
          aria-activedescendant={open && opts[active] ? `${listId}-${active}` : undefined}
          aria-invalid={error ? true : undefined}
          aria-describedby={error ? `${triggerId}-msg` : undefined}
          disabled={disabled}
          onClick={() => (open ? setOpen(false) : openMenu())}
          onKeyDown={onKeyDown}
        >
          {icon && <Icon name={icon} color="var(--muted)" />}
          <span className={selected ? "ot-select__value" : "ot-select__value ot-select__placeholder"}>
            {selected ? selected.label : placeholder}
          </span>
          <Icon name="chevDown" color="var(--muted)" />
        </button>
        {name && <input type="hidden" name={name} value={current ?? ""} />}
        {open && pos && createPortal(
          <ul
            ref={menuRef}
            className="ot-menu ot-menu--float"
            role="listbox"
            id={listId}
            aria-label={label || placeholder}
            style={{ left: pos.left, minWidth: pos.width, top: pos.top, bottom: pos.bottom, maxHeight: pos.maxHeight }}
          >
            {opts.map((o, i) => {
              const isSelected = o.value === current;
              return (
                <li
                  key={o.value}
                  id={`${listId}-${i}`}
                  role="option"
                  aria-selected={isSelected}
                  data-active={i === active}
                  className="ot-menu__item"
                  onMouseEnter={() => setActive(i)}
                  onMouseDown={(e) => e.preventDefault()}
                  onClick={() => choose(o)}
                >
                  {o.label}
                  {isSelected && (
                    <span className="ot-menu__check">
                      <Icon name="check" size={15} />
                    </span>
                  )}
                </li>
              );
            })}
          </ul>,
          document.body
        )}
      </div>
      {error && (
        <span id={`${triggerId}-msg`} className="ot-field__hint" role="alert">
          {error}
        </span>
      )}
    </div>
  );
}
