import { useState, useCallback } from "react";

/**
 * Lets a component work both ways:
 *  - controlled:   <Select value={x} onChange={setX} />
 *  - uncontrolled: <Select defaultValue="Winter" />
 */
export default function useControllable(value, defaultValue, onChange) {
  const [inner, setInner] = useState(defaultValue);
  const isControlled = value !== undefined;
  const current = isControlled ? value : inner;

  const setValue = useCallback(
    (next) => {
      if (!isControlled) setInner(next);
      onChange?.(next);
    },
    [isControlled, onChange]
  );

  return [current, setValue];
}
