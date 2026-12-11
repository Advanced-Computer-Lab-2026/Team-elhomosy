/**
 * The ONE id format of "take me there and show me" targets (frontend/src/assistant/targets.md), identical to the
 * backend's targetId (backend/src/assistant/tools/system/pages.js; a load check compares them):
 *   parts joined with "." -> lowercased, spaces removed, "/" -> "-", anything outside a-z 0-9 . - dropped, at most 80.
 *   assistId('swap.group', '7CS2') -> 'swap.group.7cs2'   assistId('week.course', 'CSEN 701') -> 'week.course.csen701'
 *   assistId('gradplan.term', 'Winter-2027/2028') -> 'gradplan.term.winter-2027-2028'
 */
export function assistId(...parts) {
  return parts
    .map((p) => String(p ?? '').toLowerCase().replace(/\s+/g, '').replace(/\//g, '-').replace(/[^a-z0-9.-]/g, ''))
    .filter(Boolean)
    .join('.')
    .slice(0, 80);
}

/**
 * For lists (inside .map(), where a hook can't be called): the same as useAssistTarget, as a plain function.
 *   {groups.map((g) => <li key={g._id} {...assistTarget('swap.group', g.studyGroup)}>…</li>)}
 */
export function assistTarget(...parts) {
  const id = assistId(...parts);
  return id ? { 'data-assist': id } : {};
}
