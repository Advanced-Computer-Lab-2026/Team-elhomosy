/**
 * For page owners: marks an element as a place the assistant can point at ("take me there and show me").
 *   <section {...useAssistTarget('pref.avoidedtimeranges')}> ... </section>
 * Ids follow frontend/src/assistant/targets.md (lowercase <page>.<thing>[.<id>]). No logic in pages: spread it.
 */
export default function useAssistTarget(id) {
  return { 'data-assist': id };
}
