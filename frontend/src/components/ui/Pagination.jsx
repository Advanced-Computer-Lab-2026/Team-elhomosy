import Button from "./Button";
import cx from "./cx";

function pageList(page, pages) {
  if (pages <= 7) return Array.from({ length: pages }, (_, i) => i + 1);
  const set = new Set([1, pages, page - 1, page, page + 1]);
  const list = [...set].filter((n) => n >= 1 && n <= pages).sort((a, b) => a - b);
  const out = [];
  list.forEach((n, i) => {
    if (i && n - list[i - 1] > 1) out.push("…");
    out.push(n);
  });
  return out;
}

/**
 * The compact page numbers of inline mode. Up to 5 pages: all of them. More: the first page, the last page and the current
 * page; every gap is one "…", except a gap that would hide exactly one page (that page is shown), and the first / last page
 * also show page 2 / the page before the last, so the strip never looks empty at the ends.
 *   11 pages:  1 → 1 2 … 11 · 2 → 1 2 … 11 · 3 → 1 2 3 … 11 · 4 → 1 … 4 … 11 · 8 → 1 … 8 … 11 · 9 → 1 … 9 10 11 · 11 → 1 … 10 11
 *    7 pages:  1 → 1 2 … 7 · 3 → 1 2 3 … 7 · 4 → 1 … 4 … 7 · 5 → 1 … 5 6 7 · 7 → 1 … 6 7
 */
export function compactPageList(page, pages) {
  if (pages <= 5) return Array.from({ length: pages }, (_, i) => i + 1);
  const keep = new Set([1, pages, page]);
  if (page === 1) keep.add(2);
  if (page === pages) keep.add(pages - 1);
  const shown = [...keep].sort((a, b) => a - b);
  const out = [];
  shown.forEach((n, i) => {
    const gap = i ? n - shown[i - 1] - 1 : 0;
    if (gap === 1) out.push(n - 1); // one hidden page: show it
    else if (gap > 1) out.push("…");
    out.push(n);
  });
  return out;
}

/**
 * Under every DataTable: "Showing x–y of n" on the left, the page buttons on the right. This is the only place a
 * list shows its record count. Nothing is shown when there are no records (the table shows its empty state).
 * Page size 20 by default.
 * inline (optional): one footer row under a table, the text far left (muted, 14px) and the page buttons far right
 * (36px buttons, compact numbers: compactPageList). The buttons are hidden when everything fits on one page, and the text then reads "Showing 11 of 11".
 */
export default function Pagination({ page = 1, total = 0, pageSize = 20, onChange, inline = false, label = "Pagination" }) {
  const pages = Math.max(1, Math.ceil(total / pageSize));
  const from = total ? (page - 1) * pageSize + 1 : 0;
  const to = Math.min(page * pageSize, total);

  if (!total) return null;
  const text = inline && pages === 1 ? `Showing ${total} of ${total}` : `Showing ${from}–${to} of ${total}`;
  return (
    <nav className={cx("ot-pager", inline && "ot-pager--inline")} aria-label={label}>
      <span aria-live="polite">{text}</span>
      {(!inline || pages > 1) && (
      <div className="ot-pager__pages">
        <Button size="sm" icon="chevLeft" aria-label="Previous page" disabled={page <= 1} onClick={() => onChange?.(page - 1)} />
        {(inline ? compactPageList(page, pages) : pageList(page, pages)).map((n, i) =>
          n === "…" ? (
            <span key={`gap${i}`} aria-hidden="true">
              …
            </span>
          ) : (
            <button
              key={n}
              type="button"
              className="ot-pager__page"
              aria-current={n === page ? "page" : undefined}
              aria-label={`Page ${n}`}
              onClick={() => onChange?.(n)}
            >
              {n}
            </button>
          )
        )}
        <Button size="sm" icon="chevRight" aria-label="Next page" disabled={page >= pages} onClick={() => onChange?.(page + 1)} />
      </div>
      )}
    </nav>
  );
}
