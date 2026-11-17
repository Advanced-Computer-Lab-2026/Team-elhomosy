import Icon from "./Icon";
import Avatar from "./Avatar";
import EmptyState from "./EmptyState";
import Spinner from "./Spinner";
import cx from "./cx";

/** First column for people: avatar + bold name + muted email. */
export function NameCell({ name, sub }) {
  return (
    <div className="ot-namecell">
      <Avatar name={name} size={30} />
      <div className="ot-namecell__text">
        <span className="ot-namecell__name">{name}</span>
        {sub && <span className="ot-namecell__sub">{sub}</span>}
      </div>
    </div>
  );
}

/**
 * Every list of records.
 * columns: [{ key, header, width?, align?, render?: (row) => node }]
 * onRowClick: whole row becomes clickable + keyboard focusable (Enter opens) and gets a chevron.
 * loading / empty: built-in states.
 * roomy: taller rows, only for short tables (Wallet).
 * selectedKey: the key of the row whose details are open next to the table (highlighted, aria-selected).
 * rowClassName: optional (row) => string | undefined, extra classes on a row's <tr> (e.g. a page's own row states).
 */
export default function DataTable({ columns, rows = [], rowKey = "_id", onRowClick, loading = false, empty, roomy = false, caption, selectedKey, rowClassName }) {
  const clickable = typeof onRowClick === "function";
  const colCount = columns.length + (clickable ? 1 : 0);
  const keyOf = (row, i) => (typeof rowKey === "function" ? rowKey(row) : row[rowKey] ?? i);

  let body;
  if (loading) {
    body = (
      <tr>
        <td colSpan={colCount}>
          <Spinner />
        </td>
      </tr>
    );
  } else if (rows.length === 0) {
    body = (
      <tr>
        <td colSpan={colCount}>{empty ?? <EmptyState title="No results" description="Try a different search or clear a filter." />}</td>
      </tr>
    );
  } else {
    body = rows.map((row, i) => (
      <tr
        key={keyOf(row, i)}
        className={rowClassName?.(row) || undefined}
        aria-selected={selectedKey !== undefined ? keyOf(row, i) === selectedKey : undefined}
        data-clickable={clickable || undefined}
        tabIndex={clickable ? 0 : undefined}
        onClick={clickable ? () => onRowClick(row) : undefined}
        onKeyDown={clickable ? (e) => { if (e.key === "Enter") onRowClick(row); } : undefined}
      >
        {columns.map((c) => (
          <td key={c.key} style={{ textAlign: c.align }}>
            {c.render ? c.render(row) : row[c.key]}
          </td>
        ))}
        {clickable && (
          <td style={{ width: 24, color: "var(--muted)" }}>
            <Icon name="chevRight" />
          </td>
        )}
      </tr>
    ));
  }

  return (
    <div className="ot-tablewrap">
      <table className={cx("ot-table", roomy && "ot-table--roomy")}>
        {caption && <caption className="ot-sr-only">{caption}</caption>}
        <thead>
          <tr>
            {columns.map((c) => (
              <th key={c.key} scope="col" style={{ width: c.width, textAlign: c.align }}>
                {c.header}
              </th>
            ))}
            {clickable && <th aria-hidden="true" style={{ width: 24 }} />}
          </tr>
        </thead>
        <tbody>{body}</tbody>
      </table>
    </div>
  );
}
