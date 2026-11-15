import { useEffect, useMemo, useState } from 'react';
import { Button, DataTable, Facts, TextField, Alert, Spinner, Icon, useToast } from '../../../components/ui';
import { errorMessage } from '../../../api/client';
import { fetchAvailableCourses, createOffering, validateNewOffering } from '../api';
import { TYPE_LABEL } from '../groupText';
import M7Modal from './M7Modal';
import GroupWhen from './GroupWhen';
import { InstructorsField, EligibleGroupsField, withDraft } from './OfferingFields';
import GroupCardsEditor, { makeRow, validateRows, rowsToGroups, problemsToErrors } from './GroupCardsEditor';

/**
 * MODULE 7, req 22: "New offering" as ONE guided pop-up, from nothing to a live offering.
 *   1 Course   the course (only courses with no offering in this term), instructors, who can take it
 *   2 Groups   one card per group type the course needs is ready to fill in; add more; problems show on their card
 *   3 Review   a "Ready to publish?" checklist and the groups in plain words, then Save as draft or Publish now
 * Moving from 2 to 3 asks the server to check everything (clashes, sessions, numbers) WITHOUT saving.
 * Saving creates the offering and its groups in one request.
 *
 *   <NewOfferingModal open termId={termId} onClose={close} onCreated={(offering) => ...} />
 */

const STEPS = ['Course', 'Groups', 'Review & publish'];
const PLURAL = { lecture: 'lectures', tutorial: 'tutorials', lab: 'labs' };

function CheckItem({ ok, children, action }) {
  return (
    <li className="ot-row">
      <span className={`ot-checkdot${ok ? ' ot-checkdot--ok' : ''}`}>
        <Icon name={ok ? 'check' : 'alert'} size={12} />
      </span>
      <span className="ot-grow">{children}</span>
      {action}
    </li>
  );
}

export default function NewOfferingModal({ open, termId, onClose, onCreated }) {
  const toast = useToast();
  const [step, setStep] = useState(1);
  const [courses, setCourses] = useState([]);
  const [termName, setTermName] = useState('');
  const [loading, setLoading] = useState(false);
  const [error, setError] = useState('');

  const [courseSearch, setCourseSearch] = useState('');
  const [courseId, setCourseId] = useState('');
  const [instructors, setInstructors] = useState([]);
  const [instructorDraft, setInstructorDraft] = useState('');
  const [eligible, setEligible] = useState([]);
  const [rows, setRows] = useState([]);
  const [rowErrors, setRowErrors] = useState({});
  const [busy, setBusy] = useState(null); // 'check' | 'draft' | 'publish'

  // Every time it opens: start from step 1 with an empty form and the courses that can still be offered.
  useEffect(() => {
    if (!open) return undefined;
    let cancelled = false;
    setStep(1);
    setCourseSearch('');
    setCourseId('');
    setInstructors([]);
    setInstructorDraft('');
    setEligible([]);
    setRows([]);
    setRowErrors({});
    setError('');
    setLoading(true);
    fetchAvailableCourses(termId)
      .then((res) => {
        if (cancelled) return;
        setCourses(res.items);
        setTermName(res.term?.name ?? '');
      })
      .catch((err) => {
        if (!cancelled) setError(errorMessage(err));
      })
      .finally(() => {
        if (!cancelled) setLoading(false);
      });
    return () => {
      cancelled = true;
    };
  }, [open, termId]);

  const course = courses.find((c) => c._id === courseId);
  // what the group cards need to know: the course's hours (sessions per week) and no groups yet
  const draftOffering = useMemo(() => (course ? { course, groups: [] } : null), [course]);
  const neededTypes = course ? ['lecture', 'tutorial', 'lab'].filter((t) => (course[`${t}Hours`] ?? 0) > 0) : [];

  const typed = courseSearch.trim() !== '';
  const matches = useMemo(() => {
    const q = courseSearch.trim().toLowerCase();
    return courses.filter((c) => `${c.code} ${c.name}`.toLowerCase().includes(q));
  }, [courses, courseSearch]);

  // Picking a course: its eligible groups come from the catalogue, and one card per group type it needs is ready.
  const pickCourse = (c) => {
    setCourseId(c._id);
    setEligible((c.recommendedFor ?? []).map(({ major, semester }) => ({ major, semester })));
    const offering = { course: c, groups: [] };
    const types = ['lecture', 'tutorial', 'lab'].filter((t) => (c[`${t}Hours`] ?? 0) > 0);
    const first = [];
    for (const t of types.length ? types : ['lecture']) first.push(makeRow(offering, t, first));
    setRows(first);
    setRowErrors({});
  };
  const changeSearch = (text) => {
    setCourseSearch(text);
    if (courseId) {
      setCourseId('');
      setEligible([]);
      setRows([]);
    }
  };

  const body = () => ({ courseId, ...(termId ? { termId } : {}), instructors: withDraft(instructors, instructorDraft), eligibleGroups: eligible, groups: rowsToGroups(rows) });

  // Step 2 -> 3: check the cards here, then let the server check clashes and sessions WITHOUT saving.
  const toReview = async () => {
    const found = validateRows(rows, draftOffering);
    setRowErrors(found);
    if (Object.keys(found).length) return;
    setBusy('check');
    setError('');
    try {
      const res = await validateNewOffering(body());
      if (res.alreadyExists) setError(`${course.code} already has an offering in ${termName}. Close this and open it from the list instead.`);
      else if (res.problems.length) {
        setRowErrors(problemsToErrors(res.problems, rows));
        setError('Some groups need a change. Each problem is shown on its card.');
      } else setStep(3);
    } catch (err) {
      setError(errorMessage(err));
    } finally {
      setBusy(null);
    }
  };

  const save = async (publish) => {
    setBusy(publish ? 'publish' : 'draft');
    setError('');
    try {
      const offering = await createOffering({ ...body(), publish });
      toast(publish ? `${offering.course.code} is published` : `${offering.course.code} saved as a draft`);
      onCreated?.(offering);
      onClose?.();
    } catch (err) {
      const problems = err?.response?.data?.details;
      if (Array.isArray(problems) && problems.some((p) => Number.isInteger(p.index))) {
        setRowErrors(problemsToErrors(problems, rows)); // something changed meanwhile: back to the cards
        setStep(2);
        setError('Some groups need a change. Each problem is shown on its card.');
      } else setError(errorMessage(err));
    } finally {
      setBusy(null);
    }
  };

  const footer =
    step === 1 ? (
      <>
        <Button variant="ghost" onClick={onClose}>
          Cancel
        </Button>
        <Button variant="primary" disabled={!course} onClick={() => setStep(2)}>
          Next: groups
        </Button>
      </>
    ) : step === 2 ? (
      <>
        <span className="ot-muted ot-text-sm">{`${rows.length} group${rows.length === 1 ? '' : 's'}`}</span>
        <Button variant="ghost" onClick={() => setStep(1)}>
          Back
        </Button>
        <Button variant="primary" loading={busy === 'check'} onClick={toReview}>
          Next: review
        </Button>
      </>
    ) : (
      <>
        <Button variant="ghost" onClick={() => setStep(2)}>
          Back
        </Button>
        <Button variant="secondary" loading={busy === 'draft'} disabled={Boolean(busy)} onClick={() => save(false)}>
          Save as draft
        </Button>
        <Button variant="primary" icon="check" loading={busy === 'publish'} disabled={Boolean(busy) || rows.length === 0} onClick={() => save(true)}>
          Publish now
        </Button>
      </>
    );

  const missingTypes = neededTypes.filter((t) => !rows.some((r) => r.type === t));

  return (
    <M7Modal
      open={open}
      onClose={onClose}
      title={course && step > 1 ? `New offering · ${course.code}` : 'New offering'}
      description={termName ? `${termName}. It stays a draft until you publish it, and you can edit it afterwards.` : undefined}
      steps={STEPS}
      step={step - 1}
      footer={footer}
    >
      {error && <Alert tone="danger">{error}</Alert>}
      {loading && <Spinner />}

      {step === 1 && !loading && (
        <div className="ot-col ot-gap-5 ot-narrow">
          <div className="ot-col ot-gap-2">
            {course ? (
              <>
                <h2 className="ot-subtitle">Course</h2>
                <div className="ot-option ot-option--selected">
                  <span className="ot-stack ot-grow">
                    <strong className="ot-mono">{course.code}</strong>
                    <span className="ot-muted">{`${course.name} · ${course.creditHours} credit hours`}</span>
                  </span>
                  <Button variant="secondary" onClick={() => changeSearch('')}>
                    Change course
                  </Button>
                </div>
              </>
            ) : (
              <>
                <TextField
                  label="Course"
                  icon="search"
                  placeholder="Type a course code or name, e.g. CSEN 6"
                  value={courseSearch}
                  onChange={(e) => changeSearch(e.target.value)}
                  hint={typed ? `${matches.length} of ${courses.length} courses match` : `${courses.length} courses have no offering in ${termName || 'this term'} yet`}
                />
                {typed &&
                  (matches.length === 0 ? (
                    <span className="ot-muted ot-text-sm">No course matches. Courses that already have an offering this term are not listed.</span>
                  ) : (
                    <ul className="ot-col ot-gap-2 ot-list-reset" aria-label="Matching courses">
                      {matches.slice(0, 6).map((c) => (
                        <li key={c._id}>
                          <button type="button" className="ot-option" onClick={() => pickCourse(c)}>
                            <span className="ot-listitem__body">
                              <span className="ot-listitem__title ot-mono">{c.code}</span>
                              <span className="ot-listitem__sub">{c.name}</span>
                            </span>
                          </button>
                        </li>
                      ))}
                      {matches.length > 6 && <li className="ot-muted ot-text-sm">{`Showing 6 of ${matches.length}. Keep typing to narrow it down.`}</li>}
                    </ul>
                  ))}
              </>
            )}
          </div>
          {course && (
            <>
              <InstructorsField value={instructors} onChange={setInstructors} draft={instructorDraft} onDraftChange={setInstructorDraft} />
              <EligibleGroupsField value={eligible} onChange={setEligible} emptyHint="Nobody yet. Add a major and semester." />
            </>
          )}
        </div>
      )}

      {step === 2 && <GroupCardsEditor offering={draftOffering} rows={rows} onChange={setRows} errors={rowErrors} />}

      {step === 3 && (
        <div className="ot-col ot-gap-5">
          <Facts
            className="ot-narrow"
            rows={[
              { label: 'Course', value: `${course.code} · ${course.name}` },
              { label: 'Instructors', value: withDraft(instructors, instructorDraft).join(', ') || '—' },
              { label: 'Who can take it', value: eligible.map((g) => `${g.major} · Sem ${g.semester}`).join(', ') || '—' },
            ]}
          />

          <div className="ot-col ot-gap-2">
            <h2 className="ot-subtitle">Ready to publish?</h2>
            <ul className="ot-col ot-gap-2 ot-list-reset">
              <CheckItem ok={withDraft(instructors, instructorDraft).length > 0} action={!withDraft(instructors, instructorDraft).length && <Button size="sm" variant="ghost" onClick={() => setStep(1)}>Add one</Button>}>
                {withDraft(instructors, instructorDraft).length ? 'An instructor is set' : 'No instructor yet'}
              </CheckItem>
              <CheckItem ok={missingTypes.length === 0 && rows.length > 0} action={(missingTypes.length > 0 || rows.length === 0) && <Button size="sm" variant="ghost" onClick={() => setStep(2)}>Add groups</Button>}>
                {rows.length === 0
                  ? 'No groups yet. You can save it as a draft and add groups later'
                  : missingTypes.length
                    ? `Missing ${missingTypes.map((t) => PLURAL[t]).join(' and ')}, which the course has hours for`
                    : `It has the group types the course needs: ${neededTypes.map((t) => PLURAL[t]).join(', ') || 'groups'}`}
              </CheckItem>
              {rows.length > 0 && <CheckItem ok>{`No room or lecturer clashes in ${termName}, and every group meets the right number of times`}</CheckItem>}
            </ul>
          </div>

          {rows.length > 0 && (
            <DataTable
              caption="Groups"
              rows={rowsToGroups(rows)}
              rowKey={(g) => `${g.type}-${g.groupNumber}`}
              columns={[
                { key: 'group', header: 'Group', render: (g) => <strong>{`${TYPE_LABEL[g.type]} ${g.groupNumber}`}</strong> },
                { key: 'when', header: 'When and where', render: (g) => <GroupWhen sessions={g.sessions} /> },
                { key: 'seats', header: 'Seats', align: 'right', render: (g) => g.maxCapacity },
              ]}
            />
          )}
        </div>
      )}
    </M7Modal>
  );
}