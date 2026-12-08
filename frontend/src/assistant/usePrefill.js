import { useCallback, useEffect, useState } from 'react';
import { clearPrefill, peekPrefill, subscribePrefill } from './prefill';

/**
 * For page owners (later): a value the assistant drafted for one of this page's fields.
 *   const { value, consume } = usePrefill('note');
 *   useEffect(() => { if (value) { setNote(value); consume(); } }, [value, consume]);
 * The page only FILLS its field; the user reviews it and presses the page's own button.
 */
export default function usePrefill(field) {
  const [value, setValue] = useState(() => peekPrefill(field));
  useEffect(() => subscribePrefill((f) => f === field && setValue(peekPrefill(field))), [field]);
  const consume = useCallback(() => clearPrefill(field), [field]);
  return { value, consume };
}
