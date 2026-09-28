import { useCallback, useId, useRef, useState } from "react";
import Icon from "./Icon";
import useControllable from "../../hooks/useControllable";
import useDismiss from "../../hooks/useDismiss";

const normalize = (o) => (typeof o === "string" ? { value: o, label: o } : o);

/**
 * Dropdown for picking ONE value in a form or toolbar.
 * To narrow a list, use <FilterBar> chips instead, never Select above a table.
 *
 * <Select label="Season" options={["Winter", "Spring", "Summer"]} value={season} onChange={setSeason} />
 * options: strings or { value, label }.
 * Keyboard: Enter/Space/ArrowDown opens, arrows move, Enter picks, Escape closes.
 */
export default function Select({ label, options = [], value, defaultValue, onChange, placeholder = "Select…", icon, width, disabled, name, id }) {
  const opts = options.map(normalize);
  const [current, setCurrent] = useControllable(value, defaultValue, onChange);
  const [open, setOpen] = useState(false);
  const [active, setActive] = useState(0);
  const rootRef = useRef(null);
  const triggerRef = useRef(null);
  const autoId = useId();
  const triggerId = id ?? autoId;
  const listId = `${triggerId}-list`;

  const close = useCallback(() => setOpen(false), []);
  useDismiss(rootRef, open, close);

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
    <div className="ot-field" style={width ? { width, flex: "none" } : undefined} ref={rootRef}>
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
        {open && (
          <ul className="ot-menu" role="listbox" id={listId} aria-label={label || placeholder}>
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
          </ul>
        )}
      </div>
    </div>
  );
}
