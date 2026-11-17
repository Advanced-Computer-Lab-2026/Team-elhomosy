import { Badge, Card, CardHeader, DataTable, EmptyState, Note, Tag } from '../../../components/ui';

/**
 * MODULE 10 (req 54): "Still to take" on the advising student's Academic history (replaces the Remaining tab).
 * Curriculum courses of the major that are neither passed nor in progress, open elective slots and the bachelor
 * project (history.remaining). Courses that must be retaken (never passed, latest attempt failed or unattended)
 * are flagged and listed first.
 *   remaining   history.remaining = { declared, items }
 *   mustRetake  useStudentRecord's Map courseCode -> latest failed / unattended attempt
 */

function prerequisitesCell(row) {
  if (row.prerequisitesText) return row.prerequisitesText;
  if (!row.prerequisites?.length) return <span className="ot-muted">None</span>;
  return (
    <div className="ot-row" style={{ gap: 'var(--space-1)' }}>
      {row.prerequisites.map((code) => (
        <Tag key={code}>{code}</Tag>
      ))}
    </div>
  );
}

export default function StillToTake({ remaining, mustRetake }) {
  if (!remaining.declared) {
    return (
      <Card>
        <CardHeader title="Still to take" icon="book" />
        <Note>Your remaining courses will appear once a major is declared.</Note>
      </Card>
    );
  }

  // Must retake first, then the curriculum order the API already gives (semester, courses before electives).
  const rows = remaining.items
    .map((r, i) => ({ ...r, retake: r.kind === 'course' ? mustRetake.get(r.courseCode) ?? null : null, position: i }))
    .sort((a, b) => Number(Boolean(b.retake)) - Number(Boolean(a.retake)) || a.position - b.position);
  const retakeCount = rows.filter((r) => r.retake).length;

  return (
    <Card>
      <div className="ot-col">
        <CardHeader
          title="Still to take"
          icon="book"
          action={
            retakeCount > 0 ? (
              <Badge tone="danger" dot={false}>
                {retakeCount} must retake
              </Badge>
            ) : null
          }
        />
        <DataTable
          caption="Still to take"
          rows={rows}
          rowKey={(r) => `${r.kind}-${r.courseCode}-${r.courseName}`}
          columns={[
            { key: 'semester', header: 'Semester', width: 100 },
            { key: 'courseCode', header: 'Code', width: 120, render: (r) => <span className="ot-mono">{r.courseCode}</span> },
            {
              key: 'courseName',
              header: 'Course',
              render: (r) => (
                <span className="m10-rec-course">
                  <span>{r.courseName}</span>
                  {r.retake && (
                    <span className="m10-rec-course__flag">
                      <Badge tone="danger" dot={false}>
                        Must retake
                      </Badge>{' '}
                      {r.retake.status === 'unattended' ? 'Unattended' : 'Failed'} – {r.retake.termLabel}
                    </span>
                  )}
                </span>
              ),
            },
            { key: 'creditHours', header: 'Credit hours', align: 'right', width: 120 },
            { key: 'prerequisites', header: 'Prerequisites', render: prerequisitesCell },
            { key: 'offeringSeasons', header: 'Offering season', render: (r) => (r.offeringSeasons ?? []).join(', ') },
          ]}
          empty={<EmptyState icon="checkCircle" title="Nothing left to take" />}
        />
      </div>
    </Card>
  );
}
