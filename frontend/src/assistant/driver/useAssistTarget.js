import { assistTarget } from './assistId';

/**
 * For page owners: marks an element as a place the assistant can point at ("take me there and show me").
 *   <section {...useAssistTarget('pref.note')}> ... </section>
 * Ids follow frontend/src/assistant/targets.md (lowercase <page>.<thing>[.<id>]; parts are normalized by assistId).
 * Inside a .map() use assistTarget(...) from './assistId' instead (same output, not a hook). No logic in pages: spread it.
 */
export default function useAssistTarget(...parts) {
  return assistTarget(...parts);
}
