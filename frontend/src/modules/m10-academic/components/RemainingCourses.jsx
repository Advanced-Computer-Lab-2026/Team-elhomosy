import { Card, DataTable, EmptyState, Note, Tag } from "../../../components/ui";

/**
 * MODULE 10, req 54: curriculum courses of the student's major that are neither passed nor in progress,
 * open elective slots and the bachelor project. Every row shows credit hours, prerequisites and offering season.
 * remaining = { declared, items } from the history API (declared is false for an undeclared major).
 */

function prerequisitesCell(row) {
  if (row.prerequisitesText) return row.prerequisitesText;
  if (row.prerequisites.length === 0)
    return <span className="ot-muted">None</span>;
  return (
    <div className="ot-row" style={{ gap: "var(--space-1)" }}>
      {row.prerequisites.map((code) => (
        <Tag key={code}>{code}</Tag>
      ))}
    </div>
  );
}

export default function RemainingCourses({ remaining }) {
  if (!remaining.declared) {
    return (
      <Card>
        <Note>Remaining courses will appear once a major is declared.</Note>
      </Card>
    );
  }

  return (
    <Card>
      <DataTable
        caption="Remaining courses"
        rows={remaining.items}
        rowKey={(r) => `${r.kind}-${r.courseCode}-${r.courseName}`}
        columns={[
          { key: "semester", header: "Semester", width: 100 },
          {
            key: "courseCode",
            header: "Code",
            width: 120,
            render: (r) => <span className="ot-mono">{r.courseCode}</span>,
          },
          { key: "courseName", header: "Course" },
          {
            key: "creditHours",
            header: "Credit hours",
            align: "right",
            width: 120,
          },
          {
            key: "prerequisites",
            header: "Prerequisites",
            render: prerequisitesCell,
          },
          {
            key: "offeringSeasons",
            header: "Offering season",
            render: (r) => r.offeringSeasons.join(", "),
          },
        ]}
        empty={<EmptyState icon="checkCircle" title="No remaining courses" />}
      />
    </Card>
  );
}
