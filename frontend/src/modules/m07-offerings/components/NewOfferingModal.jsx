import { useEffect, useId, useMemo, useRef, useState } from 'react';
import { Button, TextField, Alert, Note, Spinner, Icon, useToast } from '../../../components/ui';
import { errorMessage } from '../../../api/client';
import { fetchAvailableCourses, createOffering, validateNewOffering, fetchForecast } from '../api';
import { plural } from '../seatOutlook';
import { TYPE_LABEL } from '../groupText';
import M7Modal from './M7Modal';
import GroupWhen from './GroupWhen';
import SeatMarks from './SeatMarks';
import { WhyModal } from './SeatOutlook';
import { InstructorsField, EligibleGroupsField, withDraft } from './OfferingFields';
import GroupCardsEditor, { makeRow, validateRows, rowsToGroups, problemsToErrors, DEFAULT_CAPACITY } from './GroupCardsEditor';
import './seat-outlook.css';
import '../new-offering.css';

/**
 * MODULE 7, req 22: "New offering" as ONE guided pop-up, from nothing to a live offering.
 *   1 Course   the course (only courses offered in this term's season with no offering in it yet), instructors, who can take it
 *   2 Groups   one card per group type the course needs is ready to fill in; add more; problems show on their card
 *   3 Review   a "Ready to publish?" checklist and the groups in plain words, then Save as draft or Publish now
 * Moving from 2 to 3 asks the server to check everything (clashes, sessions, numbers) WITHOUT saving.
 * Saving creates the offering and its groups in one request.
 *
 *   <NewOfferingModal open termId={termId} onClose={close} onCreated={(offering) => ...} />
 */

const STEPS = ['Course', 'Groups', 'Review & publish'];

/**
 * Step 1's course search: a field with a dropdown of the matching courses right under it (it opens over the pop-up,
 * so the pop-up never changes size while typing). Keyboard: ↑ ↓ move, Enter picks, Esc closes.
 */
function CourseCombo({ courses, value, onChange, onPick, hint }) {
  const [open, setOpen] = useState(false);
  const [active, setActive] = useState(0);
  const listId = useId();
  const listRef = useRef(null);
  const q = value.trim().toLowerCase();
  const matches = useMemo(() => (q ? courses.filter((c) => `${c.code} ${c.name}`.toLowerCase().includes(q)) : courses), [courses, q]);

  useEffect(() => setActive(0), [q]);
  useEffect(() => {
    listRef.current?.querySelector('[aria-selected="true"]')?.scrollIntoView({ block: 'nearest' });
  }, [active]);

  const pick = (c) => {
    setOpen(false);
    onPick(c);
  };
  const onKey = (e) => {
    if (e.key === 'ArrowDown' || e.key === 'ArrowUp') {
      e.preventDefault();
      setOpen(true);
      if (matches.length) setActive((i) => (i + (e.key === 'ArrowDown' ? 1 : -1) + matches.length) % matches.length);
    } else if (e.key === 'Enter' && open && matches[active]) {
      e.preventDefault();
      pick(matches[active]);
    } else if (e.key === 'Escape' && open) {
      e.stopPropagation(); // close the list, not the pop-up
      setOpen(false);
    }
  };

  return (
    <div className="m07-combo">
      <label className="m07-combo__label" htmlFor={`${listId}-input`}>
        Course
      </label>
      <div className="m07-combo__box">
        <Icon name="search" size={16} />
        <input
          id={`${listId}-input`}
          type="text"
          role="combobox"
          aria-expanded={open}
          aria-controls={listId}
          aria-autocomplete="list"
          aria-activedescendant={open && matches[active] ? `${listId}-${matches[active]._id}` : undefined}
          placeholder="Type a course code or name, e.g. CSEN 6"
          value={value}
          autoComplete="off"
          onChange={(e) => {
            onChange(e.target.value);
            setOpen(true);
          }}
          onFocus={() => setOpen(true)}
          onBlur={() => setOpen(false)}
          onKeyDown={onKey}
        />
      </div>
      <span className="m07-combo__hint">{hint}</span>
      {open && (
        <ul className="m07-combo__list" id={listId} ref={listRef} role="listbox" aria-label="Courses">
          {matches.length === 0 ? (
            <li className="m07-combo__none" role="presentation">
              No course matches. Courses that already have an offering this term are not listed.
            </li>
          ) : (
            matches.map((c, i) => (
              <li
                key={c._id}
                id={`${listId}-${c._id}`}
                role="option"
                aria-selected={i === active}
                className={`m07-combo__opt${i === active ? ' is-active' : ''}`}
                onMouseDown={(e) => e.preventDefault()} // keep the focus in the field
                onMouseEnter={() => setActive(i)}
                onClick={() => pick(c)}
              >
                <strong className="ot-mono">{c.code}</strong>
                <span className="m07-combo__name">{c.name}</span>
                {c.creditHours != null && <span className="m07-combo__h">{`${c.creditHours} h`}</span>}
              </li>
            ))
          )}
        </ul>
      )}
    </div>
  );
}
const PLURAL = { lecture: 'lectures', tutorial: 'tutorials', lab: 'labs' };

function Stepper({ step }) {
  return (
    <ol aria-label="Steps" className="ot-row" style={{ listStyle: 'none', margin: 0, padding: '0 0 14px', gap: 10, flexWrap: 'wrap', borderBottom: '1px solid var(--border)' }}>
      {STEPS.map((label, i) => {
        const n = i + 1;
        const state = n < step ? 'done' : n === step ? 'current' : 'todo';
        return (
          <li
            key={label}
            aria-current={state === 'current' ? 'step' : undefined}
            className="ot-row"
            style={{ gap: 8, padding: '6px 12px', borderRadius: 999, background: state === 'current' ? 'var(--accent-soft)' : 'transparent', color: state === 'todo' ? 'var(--muted)' : 'var(--primary)', fontWeight: state === 'current' ? 600 : 400 }}
          >
            <span
              style={{ width: 22, height: 22, borderRadius: 999, display: 'flex', alignItems: 'center', justifyContent: 'center', fontSize: 12, ...(state === 'todo' ? { border: '1px solid var(--border-strong)' } : { background: 'var(--primary)', color: 'var(--on-primary)' }) }}
            >
              {state === 'done' ? <Icon name="check" size={12} /> : n}
            </span>
            {label}
          </li>
        );
      })}
    </ol>
  );
}

function CheckItem({ ok, children, action }) {
  return (
    <li className="ot-row" style={{ gap: 10, alignItems: 'center' }}>
      <span style={{ flex: 'none', width: 22, height: 22, borderRadius: 999, display: 'flex', alignItems: 'center', justifyContent: 'center', ...(ok ? { background: 'var(--success-bg)', color: 'var(--success)' } : { background: 'var(--warning-bg)', color: 'var(--warning)' }) }}>
        <Icon name={ok ? 'check' : 'alert'} size={12} />
      </span>
      <span style={{ flex: 1 }}>{children}</span>
      {action}
    </li>
  );
}

export default function NewOfferingModal({ open, termId, onClose, onCreated }) {
  const toast = useToast();
  const [step, setStep] = useState(1);
  const [courses, setCourses] = useState([]);
  const [termSeason, setTermSeason] = useState('');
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
  const [why, setWhy] = useState(false);
  const [forecast, setForecast] = useState(() => new Map()); // Demand Forecast: course code -> { expected, low, high } for this term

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
    setForecast(new Map());
    // the expected demand per course helps to size the groups; if it can't be loaded the form works as before
    fetchForecast(termId)
      .then((f) => !cancelled && setForecast(new Map(f.courses.map((c) => [c.code, c]))))
      .catch(() => {});
    fetchAvailableCourses(termId)
      .then((res) => {
        if (cancelled) return;
        // only the courses offered in this term's season (a course with no season recorded stays listed)
        const season = res.term?.season;
        setCourses(season ? res.items.filter((c) => !(c.offeringSeasons ?? []).length || c.offeringSeasons.includes(season)) : res.items);
        setTermName(res.term?.name ?? '');
        setTermSeason(season ?? '');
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
  // Demand Forecast: how many students are expected, and groups sized so they would be about 85% full
  const demand = course ? forecast.get(course.code) : null;
  const sized = demand && demand.expected > 0 ? neededTypes.map((t) => ({ type: t, size: DEFAULT_CAPACITY[t], groups: Math.max(1, Math.ceil(demand.expected / (DEFAULT_CAPACITY[t] * 0.85))) })) : [];
  // the bars follow the cards: the seats of each type against the students expected
  const seatsOf = (type) => rows.filter((r) => r.type === type).reduce((n, r) => n + (Number(r.maxCapacity) || 0), 0);
  const statusFor = (seats) => (!demand ? 'enough' : seats < demand.expected ? 'short' : demand.expected >= seats * 0.85 ? 'tight' : 'enough');
  const worstType = sized.length ? sized.reduce((a, b) => (seatsOf(b.type) < seatsOf(a.type) ? b : a)).type : null;
  const whyOutlook = demand && worstType ? { ...demand, live: false, status: statusFor(seatsOf(worstType)), binding: worstType, types: { [worstType]: { seats: seatsOf(worstType) } } } : null;
  const useSuggestion = () => {
    let list = [];
    for (const { type, size, groups } of sized) for (let i = 0; i < groups; i += 1) list = [...list, { ...makeRow({ course, groups: [] }, type, list), maxCapacity: String(size) }];
    setRows(list);
    setRowErrors({});
  };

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
        setRowErrors(problemsToErrors(res.problems, rows)); // shown on each card, under the field it is about: no red box
        setError(res.problems.filter((p) => !Number.isInteger(p.index)).map((p) => p.message).join(' ')); // the rest, if any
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
        setError(problems.filter((p) => !Number.isInteger(p.index)).map((p) => p.message).join(' ')); // the rest, if any
      } else setError(errorMessage(err));
    } finally {
      setBusy(null);
    }
  };

  const footer =
    step === 1 ? (
      <>
        <span className="ot-muted" style={{ marginRight: 'auto' }}>Step 1 of 3</span>
        <Button variant="ghost" onClick={onClose}>
          Cancel
        </Button>
        <Button variant="primary" disabled={!course} onClick={() => setStep(2)}>
          Next: groups
        </Button>
      </>
    ) : step === 2 ? (
      <>
        <span className="ot-muted" style={{ marginRight: 'auto' }}>
          {`Step 2 of 3 · ${rows.length} group${rows.length === 1 ? '' : 's'}`}
        </span>
        <Button variant="ghost" onClick={() => setStep(1)}>
          Back
        </Button>
        <Button variant="primary" loading={busy === 'check'} onClick={toReview}>
          Next: review
        </Button>
      </>
    ) : (
      <>
        <span style={{ marginRight: 'auto' }}>
          <Button variant="ghost" onClick={() => setStep(2)}>
            Back
          </Button>
        </span>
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
      width={880}
      title={course && step > 1 ? `New Offering · ${course.code}` : 'New Offering'}
      description={termName ? `${termName} · It stays a draft until you publish it.` : undefined}
      footer={footer}
      top={<Stepper step={step} />}
    >
      {/* the same height on every step, so the pop-up doesn't jump while typing or moving between steps */}
      <div className="m07-nof-body">
      {error && <Alert tone="danger">{error}</Alert>}
      {loading && <Spinner />}

      {step === 1 && !loading && (
        <div className="ot-col" style={{ gap: 18 }}>
          <div className="ot-col" style={{ gap: 8 }}>
            {course ? (
              <>
                <span className="m07-label">Course</span>
                <div className="ot-row" style={{ gap: 12, padding: '14px 16px', border: '2px solid var(--primary)', borderRadius: 'var(--radius-list)', background: 'var(--surface-alt)' }}>
                  <span className="ot-col" style={{ gap: 2, flex: 1 }}>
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
                {!loading && courses.length === 0 && termSeason ? (
                  <p className="ot-muted">{`No courses are offered in ${termSeason} terms yet.`}</p>
                ) : (
                <CourseCombo
                  courses={courses}
                  value={courseSearch}
                  onChange={changeSearch}
                  onPick={pickCourse}
                  hint={typed ? `${matches.length} of ${courses.length} courses match` : `${courses.length} courses have no offering in ${termName || 'this term'} yet`}
                />
                )}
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

      {step === 2 && sized.length > 0 && (
        <div className="m07-sizebar">
          <div className="m07-sizebar__top">
            <span>
              About <b>{plural(demand.expected, 'student')}</b> expected{demand.high > demand.low ? ` (${demand.low} to ${demand.high})` : ''} <span className="m07-sizebar__soft">· an estimate</span>
            </span>
            <span className="m07-sizebar__actions">
              <Button size="sm" variant="ghost" onClick={() => setWhy(true)}>
                Why this number?
              </Button>
              <Button size="sm" variant="secondary" onClick={useSuggestion} title={`Suggested: ${sized.map((g) => `${g.groups} ${g.type}${g.groups === 1 ? '' : 's'} of ${g.size}`).join(', ')}`}>
                Use suggested groups
              </Button>
            </span>
          </div>
          <SeatMarks expected={demand.expected} items={sized.map(({ type }) => ({ type, label: TYPE_LABEL[type], seats: seatsOf(type), status: statusFor(seatsOf(type)) }))} />
        </div>
      )}
      {step === 2 && <GroupCardsEditor offering={draftOffering} rows={rows} onChange={setRows} errors={rowErrors} />}

      {why && whyOutlook && <WhyModal outlook={whyOutlook} onClose={() => setWhy(false)} />}

      {step === 3 && (
        <div className="ot-col" style={{ gap: 18 }}>
          <div className="ot-grid ot-grid--3" style={{ padding: '14px 16px', borderRadius: 'var(--radius-list)', background: 'var(--surface-alt)' }}>
            <span className="ot-col" style={{ gap: 4 }}>
              <span className="ot-muted" style={{ fontSize: 12, fontWeight: 600 }}>COURSE</span>
              {`${course.code} · ${course.name}`}
            </span>
            <span className="ot-col" style={{ gap: 4 }}>
              <span className="ot-muted" style={{ fontSize: 12, fontWeight: 600 }}>INSTRUCTORS</span>
              {withDraft(instructors, instructorDraft).join(', ') || '—'}
            </span>
            <span className="ot-col" style={{ gap: 4 }}>
              <span className="ot-muted" style={{ fontSize: 12, fontWeight: 600 }}>WHO CAN TAKE IT</span>
              {eligible.map((g) => `${g.major} · Sem ${g.semester}`).join(', ') || '—'}
            </span>
          </div>

          <div className="ot-col" style={{ gap: 8 }}>
            <strong>Ready to publish?</strong>
            <ul className="ot-col" style={{ gap: 8, listStyle: 'none', margin: 0, padding: 0 }}>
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
            <div style={{ border: '1px solid var(--border)', borderRadius: 'var(--radius-card)', overflowX: 'auto' }}>
              <table className="ot-table" style={{ width: '100%' }}>
                <caption style={{ textAlign: 'left', padding: '10px 16px', fontWeight: 600 }}>Groups</caption>
                <thead>
                  <tr>
                    <th>Group</th>
                    <th>When and where</th>
                    <th>Seats</th>
                  </tr>
                </thead>
                <tbody>
                  {rowsToGroups(rows).map((g, i) => (
                    <tr key={i}>
                      <td>
                        <strong>{`${TYPE_LABEL[g.type]} ${g.groupNumber}`}</strong>
                      </td>
                      <td>
                        <GroupWhen sessions={g.sessions} />
                      </td>
                      <td>{g.maxCapacity}</td>
                    </tr>
                  ))}
                </tbody>
              </table>
            </div>
          )}
          <Note>Publishing makes it available for building schedules. You can still edit it afterwards.</Note>
        </div>
      )}
      </div>
    </M7Modal>
  );
}