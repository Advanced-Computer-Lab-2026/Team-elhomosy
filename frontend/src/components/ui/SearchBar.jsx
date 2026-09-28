import { useEffect, useRef, useState } from "react";
import Icon from "./Icon";
import IconButton from "./IconButton";
import useDebounce from "../../hooks/useDebounce";

/**
 * Full-width 44px search that sits above every list, directly above <FilterBar>.
 * - onSearch fires 300 ms after the user stops typing (debounced), so pass it straight to your fetch/URL.
 * - "/" anywhere on the page focuses it. The x clears it.
 * value: the committed search (e.g. from useUrlFilters). The input keeps its own typing state.
 */
export default function SearchBar({ value = "", onSearch, placeholder, label, delay = 300, shortcut = true }) {
  const [text, setText] = useState(value);
  const debounced = useDebounce(text, delay);
  const inputRef = useRef(null);
  const firstRun = useRef(true);

  // keep in sync if the committed value changes from outside (e.g. back button, Clear all)
  useEffect(() => setText(value), [value]);

  useEffect(() => {
    if (firstRun.current) { firstRun.current = false; return; }
    if (debounced !== value) onSearch?.(debounced.trim());
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [debounced]);

  useEffect(() => {
    if (!shortcut) return undefined;
    const onKey = (e) => {
      const tag = e.target?.tagName;
      if (e.key === "/" && tag !== "INPUT" && tag !== "TEXTAREA" && !e.target?.isContentEditable) {
        e.preventDefault();
        inputRef.current?.focus();
      }
    };
    document.addEventListener("keydown", onKey);
    return () => document.removeEventListener("keydown", onKey);
  }, [shortcut]);

  const clear = () => {
    setText("");
    onSearch?.("");
    inputRef.current?.focus();
  };

  return (
    <label className="ot-search">
      <Icon name="search" size={18} />
      <span className="ot-sr-only">{label ?? placeholder}</span>
      <input
        ref={inputRef}
        type="search"
        className="ot-search__input"
        placeholder={placeholder}
        value={text}
        onChange={(e) => setText(e.target.value)}
        onKeyDown={(e) => { if (e.key === "Enter") onSearch?.(text.trim()); if (e.key === "Escape" && text) clear(); }}
      />
      {text ? <IconButton icon="x" label="Clear search" onClick={clear} /> : shortcut && <kbd className="ot-kbd">/</kbd>}
    </label>
  );
}
