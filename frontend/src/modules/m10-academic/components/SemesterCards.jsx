import { useState } from 'react';
import { Badge, Button, Card, CardHeader, DataTable, EmptyState } from '../../../components/ui';
import { gradeTone, formatGpa } from '../recordLabels';

/**
 * MODULE 10 (reqs 54, 55): the "By semester" view of the advising student's Academic history.
 * One card per transcript section (makeups have their own card), newest first, with the in-progress term on top.
 * Header: term · section GPA · credit hours. The newest graded section starts open; older ones are collapsed.
 *   sections, current: from useStudentRecord
 */

/** The grade chip, plus "Retaken in <term> -> <grade>" under a failed / unattended course. */
function CourseCell({ row }) {
  return (
    <span className="m10-rec-course">
      <span>{row.displayName ?? row.courseName}</span>
      {row.retake && (
        <span className="m10-rec-course__retake">
          {row.retake.status === 'in_progress'
            ? `Retaking now in ${row.retake.termLabel}`
            : `Retaken in ${row.retake.termLabel} → ${row.retake.grade}`}
        </span>
      )}
    </span>
  );
}

export function GradeChip({ row }) {
  if (row.status === 'in_progress') return <span className="ot-muted">—</span>;
  return (
    <Badge tone={gradeTone(row.grade, row.status)} dot={false}>
      {row.status === 'unattended' ? `${row.grade} (unattended)` : row.grade}
    </Badge>
  );
}

const COLUMNS = [
  { key: 'courseCode', header: 'Code', width: 120, render: (r) => <span className="ot-mono">{r.courseCode}</span> },
  { key: 'course', header: 'Course', render: (r) => <CourseCell row={r} /> },
  { key: 'creditHours', header: 'Credit hours', align: 'right', width: 120 },
  { key: 'grade', header: 'Grade', width: 140, render: (r) => <GradeChip row={r} /> },
];

function SemesterCard({ title, meta, badge, rows, open, onToggle }) {
  return (
    <Card>
      <div className="ot-col">
        <CardHeader
          title={title}
          icon="calendar"
          action={
            <div className="ot-row" style={{ gap: 'var(--space-2)', flexWrap: 'nowrap' }}>
              {badge}
              <span className="ot-muted m10-rec-meta">{meta}</span>
              {onToggle && (
                <Button size="sm" variant="ghost" iconRight={open ? 'chevDown' : 'chevRight'} onClick={onToggle} aria-expanded={open}>
                  {open ? 'Hide' : 'Show'}
                </Button>
              )}
            </div>
          }
        />
        {open && <DataTable caption={title} rows={rows} rowKey="id" columns={COLUMNS} />}
      </div>
    </Card>
  );
}

export default function SemesterCards({ sections, current }) {
  // Open: the in-progress term (always) and the newest graded section; the student can open any other.
  const [openIds, setOpenIds] = useState(() => new Set(sections[0] ? [sections[0].id] : []));
  const toggle = (id) =>
    setOpenIds((prev) => {
      const next = new Set(prev);
      if (next.has(id)) next.delete(id);
      else next.add(id);
      return next;
    });

  if (!current && sections.length === 0) {
    return (
      <Card>
        <EmptyState icon="book" title="No courses yet" description="Your terms appear here once you are registered for courses." />
      </Card>
    );
  }

  return (
    <div className="ot-col">
      {current && (
        <SemesterCard
          title={current.label}
          meta={`${current.creditHours} credit hours`}
          badge={<Badge tone="info">In progress</Badge>}
          rows={current.rows}
          open
        />
      )}
      {sections.map((s) => (
        <SemesterCard
          key={s.id}
          title={s.label}
          meta={`GPA ${formatGpa(s.gpa)} · ${s.creditHours} credit hours`}
          rows={s.rows}
          open={openIds.has(s.id)}
          onToggle={() => toggle(s.id)}
        />
      ))}
    </div>
  );
}
