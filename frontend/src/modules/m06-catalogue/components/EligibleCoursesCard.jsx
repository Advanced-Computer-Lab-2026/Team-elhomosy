import { useState } from 'react';
import { Alert, Button, Card, CardHeader, DataTable, EmptyState, Note, Tag } from '../../../components/ui';

const TYPE_LABELS = { core: 'Core', elective: 'Elective', huma: 'Humanities' };

/**
 * MODULE 6, reqs 70-71: other courses the student is eligible for in the draft's term, with an Add button.
 *   courses    eligibleCourses from GET draft-schedule: [{ courseId, code, name, creditHours, courseType, semester, inDraft }]
 *   termName   e.g. "Winter 2026/2027"
 *   editable   false once the schedule is no longer a draft
 *   allowance  the student's credit-hour allowance
 *   usedHours  hours already in the draft
 *   onAdd      (courseId) => Promise   (req 71; the backend re-checks every rule)
 */
export default function EligibleCoursesCard({ courses, termName, editable, allowance, usedHours, onAdd }) {
  const [adding, setAdding] = useState(null); // courseId being added
  const [error, setError] = useState('');

  const add = async (c) => {
    setError('');
    try {
      setAdding(String(c.courseId));
      await onAdd(c.courseId);
    } catch (err) {
      setError(err.message);
    } finally {
      setAdding(null);
    }
  };

  const blockReason = (c) => {
    if (!editable) return 'The schedule is no longer a draft';
    if (usedHours + c.creditHours > allowance) return `Over the allowance: ${usedHours} + ${c.creditHours} of ${allowance} hours`;
    return null;
  };

  return (
    <Card>
      <CardHeader title="Other eligible courses" icon="book" />
      {error && (
        <Alert tone="danger" title="Could not add the course">
          {error}
        </Alert>
      )}
      <DataTable
        caption={`Courses the student can take in ${termName}`}
        rows={courses}
        rowKey={(c) => String(c.courseId)}
        columns={[
          { key: 'code', header: 'Code', width: 120, render: (c) => <Tag>{c.code}</Tag> },
          { key: 'name', header: 'Course', render: (c) => c.name },
          { key: 'type', header: 'Type', width: 120, render: (c) => TYPE_LABELS[c.courseType] ?? c.courseType },
          { key: 'semester', header: 'Semester', width: 100, align: 'right', render: (c) => c.semester },
          { key: 'hours', header: 'Credit hours', width: 130, align: 'right', render: (c) => c.creditHours },
          {
            key: 'action',
            header: 'Action',
            width: 120,
            render: (c) =>
              c.inDraft ? (
                <Tag>In draft</Tag>
              ) : (
                <Button
                  size="sm"
                  icon="plus"
                  loading={adding === String(c.courseId)}
                  disabled={Boolean(blockReason(c)) || adding !== null}
                  title={blockReason(c) ?? `Add ${c.code} to the draft`}
                  onClick={() => add(c)}
                >
                  Add
                </Button>
              ),
          },
        ]}
        empty={
          <EmptyState
            icon="book"
            title="No other eligible courses"
            description={`Nothing else published for ${termName} fits this student's progress.`}
          />
        }
      />
      <Note>
        Only published {termName} offerings in the student's curriculum up to their current semester, not yet passed,
        with every prerequisite passed. Mandatory courses are listed above.
      </Note>
    </Card>
  );
}
