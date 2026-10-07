import { useEffect, useMemo, useState } from 'react';
import { Drawer, Button, TextField, Alert, Note, Spinner, useToast } from '../../../components/ui';
import { errorMessage } from '../../../api/client';
import { fetchAvailableCourses, createOffering } from '../api';
import { InstructorsField, EligibleGroupsField, withDraft } from './OfferingFields';

/**
 * MODULE 7, req 22: the "New offering" drawer.
 * The admin types to find a course (matches appear right under the search box, one click picks it),
 * only courses that have no offering in this term yet are listed. Then adds instructors, and checks the
 * eligible groups (pre-filled from the catalogue). It is saved as a DRAFT with no groups;
 * groups are added afterwards from the right panel.
 *
 *   <NewOfferingDrawer open={open} termId={termId} onClose={close} onCreated={(offering) => ...} />
 *   termId: the term chosen at the top of the page (empty = the current term).
 */

export default function NewOfferingDrawer({ open, termId, onClose, onCreated }) {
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
    fetchAvailableCourses(termId)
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
  }, [open, termId]);

  const course = courses.find((c) => c._id === courseId);

  // Courses matching the search box, shown as a short clickable list (the first few; typing narrows it).
  const MAX_RESULTS = 8;
  const matches = useMemo(() => {
    const q = courseSearch.trim().toLowerCase();
    return courses.filter((c) => !q || `${c.code} ${c.name}`.toLowerCase().includes(q));
  }, [courses, courseSearch]);

  // Picking a course pre-fills its eligible groups from the catalogue. The admin can still change them.
  const pickCourse = (id) => {
    setCourseId(id);
    const picked = courses.find((c) => c._id === id);
    setEligible((picked?.recommendedFor ?? []).map(({ major, semester }) => ({ major, semester })));
  };

  // Typing again means "find another course": the current choice is dropped.
  const changeSearch = (text) => {
    setCourseSearch(text);
    if (courseId) {
      setCourseId('');
      setEligible([]);
    }
  };

  const save = async () => {
    setSaving(true);
    setError('');
    try {
      const offering = await createOffering({ courseId, ...(termId ? { termId } : {}), instructors: withDraft(instructors, instructorDraft), eligibleGroups: eligible });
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
            onChange={(e) => changeSearch(e.target.value)}
            hint={course ? undefined : `${matches.length} of ${courses.length} courses have no offering this term`}
          />

          {course ? (
            // the chosen course, with a way to pick another one
            <div className="ot-listitem ot-listitem--bordered ot-listitem--selected">
              <span className="ot-listitem__body">
                <span className="ot-listitem__title ot-mono">{course.code}</span>
                <span className="ot-listitem__sub">
                  {course.name} · {course.creditHours} credit hours · {course.courseType}
                </span>
              </span>
              <Button size="sm" variant="ghost" onClick={() => changeSearch('')}>
                Change
              </Button>
            </div>
          ) : matches.length === 0 ? (
            <Note>No course matches. Courses that already have an offering this term are not listed.</Note>
          ) : (
            <ul className="ot-col" style={{ gap: 6, listStyle: 'none', margin: 0, padding: 0 }} aria-label="Matching courses">
              {matches.slice(0, MAX_RESULTS).map((c) => (
                <li key={c._id}>
                  <button
                    type="button"
                    className="ot-listitem ot-listitem--bordered"
                    onClick={() => pickCourse(c._id)}
                    style={{ cursor: 'pointer' }}
                  >
                    <span className="ot-listitem__body">
                      <span className="ot-listitem__title ot-mono">{c.code}</span>
                      <span className="ot-listitem__sub">{c.name}</span>
                    </span>
                  </button>
                </li>
              ))}
            </ul>
          )}
          {!course && matches.length > MAX_RESULTS && (
            <Note>
              Showing {MAX_RESULTS} of {matches.length}. Keep typing to narrow it down.
            </Note>
          )}

          <InstructorsField value={instructors} onChange={setInstructors} draft={instructorDraft} onDraftChange={setInstructorDraft} />
          <EligibleGroupsField value={eligible} onChange={setEligible} emptyHint="None yet. Picking a course fills in the groups it is recommended for." />
        </>
      )}
    </Drawer>
  );
}