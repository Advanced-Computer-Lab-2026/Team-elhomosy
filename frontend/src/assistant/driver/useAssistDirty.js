import { useEffect, useRef } from 'react';
import { setDirty } from './registry';

/**
 * For page owners with a form: while `dirty` is true (unsaved changes), the assistant never navigates away by itself;
 * the user gets a button instead.
 *   useAssistDirty(draft !== saved);
 */
let nextToken = 1;
export default function useAssistDirty(dirty) {
  const token = useRef(null);
  if (token.current === null) token.current = `dirty-${nextToken++}`;
  useEffect(() => {
    setDirty(token.current, Boolean(dirty));
    return () => setDirty(token.current, false);
  }, [dirty]);
}
