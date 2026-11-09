import { useEffect, useMemo, useState } from 'react';
import { Alert, Button, Card, CardHeader, Checkbox, DataTable, EmptyState, Note, Tag } from '../../../components/ui';

/**
 * MODULE 6, req 63: pick the mandatory courses to include in an advising draft.
 * Mandatory courses come first and use up the hours; the backend re-checks every rule on save.
 *   courses     mandatoryCourses from GET draft-schedule: [{ courseId, code, name, creditHours, reason, whenLabel, offeringId, selected }]
 *   allowance   the student's credit-hour allowance
 *   otherHours  hours of the non-mandatory courses already in the draft
 *   editable    false once the schedule is no longer a draft
 *   onSave      (courseIds) => Promise
 */
export default function MandatoryCoursesCard({ courses, allowance, otherHours, editable, onSave }) {
  const initial = useMemo(() => courses.filter((c) => c.selected).map((c) => String(c.courseId)), [courses]);
  const [picked, setPicked] = useState(new Set(initial));
  const [saving, setSaving] = useState(false);
  const [error, setError] = useState('');

  useEffect(() => setPicked(new Set(initial)), [initial]); // reset after each reload

  const toggle = (id) =>
    setPicked((prev) => {
      const next = new Set(prev);
      next.has(id) ? next.delete(id) : next.add(id);
      return next;
    });

  const pickedHours = courses.filter((c) => picked.has(String(c.courseId))).reduce((s, c) => s + c.creditHours, 0);
  const usedHours = pickedHours + otherHours;
  const overLimit = usedHours > allowance;
  const changed = picked.size !== initial.length || initial.some((id) => !picked.has(id));

  const save = async () => {
    setError('');
    try {
      setSaving(true);
      await onSave([...picked]);
    } catch (err) {
      setError(err.message);
    } finally {
      setSaving(false);
    }
  };

  return (
    <Card>
      <CardHeader
        title="Mandatory courses"
        icon="alert"
        action={
          editable && courses.length > 0 ? (
            <Button variant="primary" icon="check" loading={saving} disabled={!changed || overLimit} onClick={save}>
              Save
            </Button>
          ) : null
        }
      />

      {error && (
        <Alert tone="danger" title="Could not save the mandatory courses">
          {error}
        </Alert>
      )}

      {courses.length === 0 ? (
        <EmptyState icon="checkCircle" title="No mandatory courses" description="This student has no failed or unattended courses left to repeat." />
      ) : (
        <div className="ot-col">
          <p>
            <strong>{usedHours}</strong> of <strong>{allowance}</strong> credit hours used
            {otherHours > 0 && ` (${otherHours} by other courses already in the draft)`}
          </p>
          {overLimit && (
            <Alert tone="warning" title="Over the credit-hour allowance">
              Mandatory courses use the hours first. Untick a course or remove a non-mandatory course from the draft.
            </Alert>
          )}
          <DataTable
            caption="Mandatory courses"
            rows={courses}
            rowKey={(c) => String(c.courseId)}
            columns={[
              {
                key: 'pick',
                header: 'Include',
                width: 90,
                render: (c) => (
                  <Checkbox
                    aria-label={`Include ${c.code}`}
                    checked={picked.has(String(c.courseId))}
                    disabled={!editable || !c.offeringId}
                    onChange={() => toggle(String(c.courseId))}
                  />
                ),
              },
              { key: 'code', header: 'Code', width: 120, render: (c) => <Tag>{c.code}</Tag> },
              { key: 'name', header: 'Course', render: (c) => c.name },
              { key: 'reason', header: 'Why mandatory', render: (c) => `${c.reason} – ${c.whenLabel}` },
              { key: 'hours', header: 'Credit hours', width: 130, align: 'right', render: (c) => c.creditHours },
              { key: 'offered', header: 'This term', width: 170, render: (c) => (c.offeringId ? 'Offered' : <Tag>Not offered this term</Tag>) },
            ]}
          />
          {!editable && <Note>The schedule is no longer a draft, so mandatory courses can't be changed.</Note>}
        </div>
      )}
    </Card>
  );
}
