import Button from "./Button";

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

/** "Showing x–y of n" + pages. Always under a DataTable. Page size 20 by default. */
export default function Pagination({ page = 1, total = 0, pageSize = 20, onChange }) {
  const pages = Math.max(1, Math.ceil(total / pageSize));
  const from = total ? (page - 1) * pageSize + 1 : 0;
  const to = Math.min(page * pageSize, total);

  return (
    <nav className="ot-pager" aria-label="Pagination">
      <span>{total ? `Showing ${from}–${to} of ${total}` : "No results"}</span>
      <div className="ot-pager__pages">
        <Button size="sm" icon="chevLeft" aria-label="Previous page" disabled={page <= 1} onClick={() => onChange?.(page - 1)} />
        {pageList(page, pages).map((n, i) =>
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
    </nav>
  );
}
