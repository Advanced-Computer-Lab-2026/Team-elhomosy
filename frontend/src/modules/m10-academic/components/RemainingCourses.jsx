import { useEffect, useState } from "react";
import { EmptyState, Note, Pagination, Tag, useFitRows } from "../../../components/ui";

/**
 * MODULE 10, req 54: curriculum courses of the student's major that are neither passed nor in progress,
 * open elective slots and the bachelor project, grouped under a Semester band, 9 rows to a page.
 * Every row shows credit hours, prerequisites and offering season.
 * remaining = { declared, items } from the history API (declared is false for an undeclared major).
 */

const PAGE_SIZE = 9; // phones only: elsewhere the page size is what fits the screen (useFitRows)

function prerequisitesCell(row) {
  if (row.prerequisitesText) return row.prerequisitesText;
  if (!row.prerequisites?.length) return <span className="ot-muted">None</span>;
  return (
    <div className="ot-row" style={{ gap: "var(--space-1)" }}>
      {row.prerequisites.map((code) => (
        <Tag key={code}>{code}</Tag>
      ))}
    </div>
  );
}

const bandOf = (r) => (r.semester != null && r.semester !== "" ? `Semester ${r.semester}` : "Electives and project");

const ROW = 42; // a compact course row (prerequisite tags included)
const BAND = 37; // a "Semester N" heading row

export default function RemainingCourses({ remaining, pageSize: fixedSize }) {
  const [page, setPage] = useState(1);
  const items = remaining.items ?? [];
  useEffect(() => setPage(1), [remaining]);
  // As many rows as fit the screen (room for two Semester headings on a page), so the page never scrolls; a page may
  // still pass a fixed pageSize. Phones: the default 9.
  const fit = useFitRows({ rowHeight: ROW, min: 3, fallback: PAGE_SIZE, page, onPage: setPage, reserve: 2 * BAND });
  const pageSize = fixedSize ?? fit.size;

  if (!remaining.declared) return <Note>Remaining courses will appear once a major is declared.</Note>;
  if (items.length === 0) return <EmptyState icon="checkCircle" title="No remaining courses" />;

  const pageItems = items.slice((page - 1) * pageSize, page * pageSize);
  const body = [];
  let band = null;
  pageItems.forEach((r, i) => {
    if (bandOf(r) !== band) {
      band = bandOf(r);
      body.push(
        // td (not th) with colSpan: useFitRows stretches course rows only, never these headings
        <tr key={`band-${band}-${i}`} className="m10-s-band">
          <td colSpan={5}>{band}</td>
        </tr>,
      );
    }
    body.push(
      <tr key={`${r.kind}-${r.courseCode}-${r.courseName}`}>
        <td>
          <span className="ot-mono">{r.courseCode}</span>
        </td>
        <td>{r.courseName}</td>
        <td style={{ textAlign: "right" }}>{r.creditHours}</td>
        <td>{prerequisitesCell(r)}</td>
        <td>{(r.offeringSeasons ?? []).join(", ")}</td>
      </tr>,
    );
  });

  return (
    <section className="m10-s-sec m10-s-sec--fit" aria-label="Remaining courses">
      <div className="ot-fit" ref={fit.ref}>
      <div className="ot-tablewrap">
        <table className="ot-table">
          <caption className="ot-sr-only">Remaining courses</caption>
          <thead>
            <tr>
              <th scope="col" style={{ width: 120 }}>Code</th>
              <th scope="col">Course</th>
              <th scope="col" style={{ width: 120, textAlign: "right" }}>Credit hours</th>
              <th scope="col">Prerequisites</th>
              <th scope="col">Offering season</th>
            </tr>
          </thead>
          <tbody>{body}</tbody>
        </table>
      </div>
      </div>
      <div className="ot-fit-foot">
        <Pagination page={page} total={items.length} pageSize={pageSize} onChange={setPage} />
      </div>
    </section>
  );
}
