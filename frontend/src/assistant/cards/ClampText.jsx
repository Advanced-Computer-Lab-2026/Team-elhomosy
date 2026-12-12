import { useLayoutEffect, useRef, useState } from 'react';

/**
 * Long card text: at most 3 lines, with "Show more" / "Show less" only when the text really overflows.
 * Measured after layout (and again when the panel is resized), so short text never gets the button.
 */
export default function ClampText({ children, className = '' }) {
  const box = useRef(null);
  const [open, setOpen] = useState(false);
  const [overflows, setOverflows] = useState(false);

  useLayoutEffect(() => {
    const el = box.current;
    if (!el || open) return undefined;
    const measure = () => setOverflows(el.scrollHeight > el.clientHeight + 1);
    measure();
    if (typeof ResizeObserver !== 'function') return undefined;
    const ro = new ResizeObserver(measure);
    ro.observe(el);
    return () => ro.disconnect();
  }, [children, open]);

  return (
    <span className={`hs-clamp ${className}`}>
      <span ref={box} className={open ? 'hs-clamp__text' : 'hs-clamp__text hs-clamp__text--clamped'}>
        {children}
      </span>
      {(overflows || open) && (
        <button type="button" className="hs-link hs-link--button hs-clamp__toggle" aria-expanded={open} onClick={() => setOpen((v) => !v)}>
          {open ? 'Show less' : 'Show more'}
        </button>
      )}
    </span>
  );
}
