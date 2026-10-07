import { useEffect, useMemo, useState } from 'react';
import { Drawer, Button, Select, TextField, Alert, Note, Spinner, useToast } from '../../../components/ui';
import { errorMessage } from '../../../api/client';
import { fetchAvailableCourses, createOffering } from '../api';
import { InstructorsField, EligibleGroupsField, withDraft } from './OfferingFields';

/**
 * MODULE 7, req 22: the "New offering" drawer.
 * The admin picks a course that has no offering in this term yet, adds instructors, and checks the
 * eligible groups (pre-filled from the catalogue). It is saved as a DRAFT with no groups;
 * groups are added afterwards from the right panel.
 *
 *   <NewOfferingDrawer open={open} onClose={close} onCreated={(offering) => ...} />
 */

export default function NewOfferingDrawer({ open, onClose, onCreated }) {
  const toast = useToast();

  const [courses, setCourses] = useState([]);
  const [termName, setTermName] = useState('');
  const [loading, setLoading] = useState(false);
  const [loadError, setLoadError] = useState('');

  const [courseSearch, setCourseSearch] = useState('');
  const [courseId, setCourseId] = useState('');
  const [instructors, setInstructors] = useState([]);
  const [instructorDraft, setInstructorDraft] = useState('');
  const [eligible, setEligible] = useState([]);
  const [saving, setSaving] = useState(false);
  const [error, setError] = useState('');

  // Every time the drawer opens: start with an empty form and load the courses that can still be offered.
  useEffect(() => {
    if (!open) return undefined;
    let cancelled = false;
    setCourseSearch('');
    setCourseId('');
    setInstructors([]);
    setInstructorDraft('');
    setEligible([]);
    setError('');
    setLoadError('');
    setLoading(true);
    fetchAvailableCourses()
      .then((res) => {
        if (cancelled) return;
        setCourses(res.items);
        setTermName(res.term?.name ?? '');
      })
      .catch((err) => {
        if (!cancelled) setLoadError(errorMessage(err));
      })
      .finally(() => {
        if (!cancelled) setLoading(false);
      });
    return () => {
      cancelled = true;
    };
  }, [open]);

  const course = courses.find((c) => c._id === courseId);

  // The catalogue has about a hundred courses, so the search box narrows the dropdown.
  const courseOptions = useMemo(() => {
    const q = courseSearch.trim().toLowerCase();
    return courses
      .filter((c) => !q || `${c.code} ${c.name}`.toLowerCase().includes(q) || c._id === courseId)
      .map((c) => ({ value: c._id, label: `${c.code} · ${c.name}` }));
  }, [courses, courseSearch, courseId]);

  // Picking a course pre-fills its eligible groups from the catalogue. The admin can still change them.
  const pickCourse = (id) => {
    setCourseId(id);
    const picked = courses.find((c) => c._id === id);
    setEligible((picked?.recommendedFor ?? []).map(({ major, semester }) => ({ major, semester })));
  };

  const save = async () => {
    setSaving(true);
    setError('');
    try {
      const offering = await createOffering({ courseId, instructors: withDraft(instructors, instructorDraft), eligibleGroups: eligible });
      toast(`${offering.course.code} offering created as a draft`);
      onCreated?.(offering);
      onClose?.();
    } catch (err) {
      setError(errorMessage(err));
    } finally {
      setSaving(false);
    }
  };

  return (
    <Drawer
      open={open}
      onClose={onClose}
      title="New offering"
      description={`Adds a draft offering${termName ? ` to ${termName}` : ''}. You can add its groups next.`}
      footer={
        <>
          <Button variant="ghost" onClick={onClose}>
            Cancel
          </Button>
          <Button variant="primary" icon="check" loading={saving} disabled={!courseId} onClick={save}>
            Create offering
          </Button>
        </>
      }
    >
      {loadError && <Alert tone="danger">{loadError}</Alert>}
      {error && <Alert tone="danger">{error}</Alert>}

      {loading ? (
        <Spinner />
      ) : (
        <>
          <TextField
            label="Find a course"
            icon="search"
            placeholder="Code or name, e.g. CSEN 7"
            value={courseSearch}
            onChange={(e) => setCourseSearch(e.target.value)}
            hint={`${courseOptions.length} of ${courses.length} courses have no offering this term`}
          />
          <Select
            label="Course"
            options={courseOptions}
            value={courseId}
            onChange={pickCourse}
            placeholder={courseOptions.length ? 'Choose a course' : 'No course matches'}
          />
          {course && (
            <Note>
              {course.creditHours} credit hours · {course.courseType}
            </Note>
          )}

          <InstructorsField value={instructors} onChange={setInstructors} draft={instructorDraft} onDraftChange={setInstructorDraft} />
          <EligibleGroupsField value={eligible} onChange={setEligible} emptyHint="None yet. Picking a course fills in the groups it is recommended for." />
        </>
      )}
    </Drawer>
  );
}