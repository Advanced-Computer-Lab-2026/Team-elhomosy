<<<<<<< Updated upstream
import { useEffect, useMemo, useState } from 'react';
import { Alert, Badge, Button, EmptyState, Icon, IconButton, Modal, Select, Spinner, TextField } from '../../../components/ui';
=======
import { useEffect, useMemo, useRef, useState } from 'react';
import { Alert, Badge, Button, EmptyState, IconButton, Modal, Select, Spinner, TextField } from '../../../components/ui';
>>>>>>> Stashed changes
import { errorMessage } from '../../../api/client';
import { createExtraHoursRequest, fetchExtraHoursOptions, fetchExtraHoursStudents } from '../api';
import { KIND_LABEL, money } from '../extraHours';
import './extra-hours.css';

/**
 * Can an extra hours request be valid for this student right now? Only for a course that does not fit in the hours
 * still free in the draft (req 63). If the biggest available course still fits, the advisor just adds it to the draft.
 */
const hasBachelorHuma = (options) => (options?.courses ?? []).some((c) => c.bachelorHuma);

function needsExtra(options) {
  const { draft, courses = [] } = options;
  if (hasBachelorHuma(options)) return true; // req 60: with the bachelor project, humanities are always extra hours
  const free = draft.covered - draft.draftHours;
  if (free <= 0) return true; // the draft is full (or over): any further course goes beyond the allowance
  const biggest = Math.max(0, ...courses.map((c) => c.creditHours || 0));
  return biggest > free;
}

/**
 * What the Advisor needs to know before asking, in words: one sentence saying whether extra hours can be asked for and
 * why, then a short breakdown that adds up (allowance + extra hours already granted = most allowed, and the draft).
 */
function HoursSummary({ options }) {
  const { limits, draft, student, hasPending } = options;
  const name = student.fullName;
  const first = name.split(' ')[0];
  const refs = limits.usedBy.map((u) => `${u.reference ?? 'a request'} · ${u.settlementStatus ?? u.decision}`).join(', ');

  // The one sentence, most blocking reason first
  let tone = null; // null = plain sentence, otherwise an Alert
  let title = '';
  let text = '';
  if (limits.onProbation) {
    tone = 'danger';
    title = 'Extra hours are not allowed';
    text = `${name} is on probation, so extra hours can't be requested.`;
  } else if (hasPending) {
    tone = 'warning';
    title = 'A request is already waiting';
    text = `${name} already has a request waiting for the coordinator. Withdraw it or wait for the decision before sending another.`;
  } else if (!draft.exists) {
    tone = 'warning';
    title = 'No draft schedule yet';
    text = `Create ${name}'s draft schedule first. Extra hours are only for courses that don't fit in the allowance.`;
  } else if (!draft.editable) {
    tone = 'warning';
    title = 'Schedule already processed';
    text = `${name}'s schedule is processed. Reopen it before asking for extra hours.`;
  } else if (hasBachelorHuma(options)) {
    // req 60: the humanities of a bachelor schedule are extra hours whatever the allowance says
    text = `With the bachelor project, humanities are always extra hours. ${first}'s draft has ${draft.draftHours} h; the allowance is ${draft.covered} h.`;
  } else if (limits.available === 0) {
    tone = 'warning';
    title = 'No extra hours left';
    text =
      limits.alreadyRequested > 0
        ? `${first} already has ${limits.alreadyRequested} extra hours this term (${refs}). That is the most allowed, so no more can be requested.`
        : `${first} can't get extra hours: the allowance is already the most allowed (${limits.maxAllowed} h).`;
  } else if (draft.draftHours > draft.covered) {
    const over = draft.draftHours - draft.covered;
    if (over > limits.available) {
      tone = 'warning';
      title = 'The draft is too full';
      text = `${first}'s draft has ${draft.draftHours} h, ${over} h more than allowed, but only ${limits.available} extra hours can be granted. Remove ${over - limits.available} h from the draft first.`;
    } else {
      text = `${first}'s draft is ${over} h beyond what is covered. You can ask for up to ${over} extra ${over === 1 ? 'hour' : 'hours'}.`;
    }
  } else {
    const free = draft.covered - draft.draftHours;
    if (!needsExtra(options)) {
      // nothing could need extra hours yet: say so instead of offering a form that can only fail
      tone = 'info';
      title = 'Extra hours are not needed yet';
      text = `${first}'s draft has ${draft.draftHours} h of the ${draft.covered} h allowed, so ${free} h are still free. Add courses to the draft directly; extra hours are only for a course that no longer fits.`;
    } else {
      text = `${first}'s draft has ${draft.draftHours} h of the ${draft.covered} h allowed, so ${free} h are still free. Add courses that fit to the draft directly; extra hours are only for a course that doesn't fit.`;
    }
  }

  // The bar is only for a student who can still be asked for hours; every blocked case is explained by its message alone
  const showBreakdown = !tone;
  return (
    <div className="ot-col" style={{ gap: 'var(--space-3)' }}>
      {tone ? (
        <Alert tone={tone} title={title}>
          {text}
        </Alert>
      ) : (
        <p className="m08-eh-lead">{text}</p>
      )}
      {showBreakdown && (
        <div className="m08-eh-meter">
          <div className="m08-eh-bar" role="img" aria-label={`${limits.standardAllowance} hours allowance, ${limits.alreadyRequested} already granted, ${limits.available} still available, ${draft.draftHours} in the draft`}>
            <span className="is-base" style={{ flexGrow: limits.standardAllowance }} />
            {limits.alreadyRequested > 0 && <span className="is-granted" style={{ flexGrow: limits.alreadyRequested }} />}
            {limits.available > 0 && <span className="is-room" style={{ flexGrow: limits.available }} />}
            <i className="m08-eh-bar__draft" style={{ left: `${(draft.draftHours / Math.max(limits.maxAllowed, draft.draftHours)) * 100}%` }} />
          </div>
          <div className="m08-eh-legend">
            <span className="is-base">
              <i /> <b>{limits.standardAllowance} h</b> allowance
            </span>
            {limits.alreadyRequested > 0 && (
              <span className="is-granted">
                <i /> <b>+{limits.alreadyRequested} h</b> already granted
              </span>
            )}
            {limits.available > 0 && (
              <span className="is-room">
                <i /> <b>+{limits.available} h</b> you can still request
              </span>
            )}
            <span className="is-draft">
              <i /> <b>{draft.draftHours} h</b> in the draft{draft.mandatoryHours ? ` (${draft.mandatoryHours} h mandatory)` : ''}
            </span>
          </div>
          <p className="m08-eh-rule">
            {limits.graduatingWithinYear ? 'Graduating within one year: up to 34 h in total.' : `Not graduating within one year: at most 3 h above the allowance, so ${limits.maxAllowed} h in total.`}
          </p>
        </div>
      )}
    </div>
  );
}

/**
 * Req 83 (Advisor): request extra credit hours for one of my advising students. Shows the student's allowance, how
 * many extra hours the rules leave (probation: none; not graduating within a year: +3; graduating: up to 34) and their
 * draft schedule. Following req 63, extra hours only cover what goes BEYOND the allowance: mandatory courses use it
 * first, so the courses offered are the draft's other courses ("In draft") and eligible courses not in it yet
 * ("To add"). Shows the hours asked for each course (1 up to its credit hours), how many are really needed and a live
 * itemized total. Every rule and price is checked again by the server.
 */
<<<<<<< Updated upstream
// Before a student is chosen: the pop-up's body is PICK_BODY px tall (the field + room under it), and the student list may
// be STUDENT_LIST px tall (it scrolls inside), so it ends inside the pop-up: over the buttons at most, never below its edge.
const PICK_BODY = 170;
const STUDENT_LIST = 160; // = PICK_BODY - the field (about 66) + the footer (about 56)

// The pop-up's two steps (like New Course): 1 the student and their hours, 2 the courses and the total
const STEPS = ['Student', 'Courses'];
function Stepper({ step }) {
  return (
    <ol aria-label="Steps" className="m08-ehm__steps">
      {STEPS.map((label, i) => {
        const n = i + 1;
        const state = n < step ? 'done' : n === step ? 'current' : 'todo';
        return (
          <li key={label} className={`m08-ehm__step is-${state}`} aria-current={state === 'current' ? 'step' : undefined}>
            <span className="m08-ehm__dot">{state === 'done' ? <Icon name="check" size={12} /> : n}</span>
            {label}
          </li>
        );
      })}
    </ol>
  );
}

export default function NewExtraHoursModal({ open, onClose, onCreated }) {
=======
export default function NewExtraHoursModal({ open, onClose, onCreated, studentId: presetStudentId = '', preselectCourseIds = null }) {
  // optional (Choose courses, req 60): course ids ticked, with all their hours, as soon as the options load; ids not in the options are ignored
  const preselect = useRef(preselectCourseIds);
  preselect.current = preselectCourseIds;
>>>>>>> Stashed changes
  const [students, setStudents] = useState(null);
  const [studentId, setStudentId] = useState('');
  const [options, setOptions] = useState(null);
  const [loading, setLoading] = useState(false);
  const [chosen, setChosen] = useState([]); // [{ id, hours }]
  const [pick, setPick] = useState('');
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState('');
  const [step, setStep] = useState(1);

  useEffect(() => {
    if (!open) return;
<<<<<<< Updated upstream
    setStep(1);
    setStudentId('');
=======
    setStudentId(presetStudentId); // Choose courses opens the pop-up for its own student
>>>>>>> Stashed changes
    setOptions(null);
    setChosen([]);
    setError('');
    fetchExtraHoursStudents()
      .then(setStudents)
      .catch((err) => setError(errorMessage(err)));
  }, [open, presetStudentId]);

  useEffect(() => {
    if (!studentId) return;
    setStep(1);
    setLoading(true);
    setOptions(null);
    setChosen([]);
    setError('');
    fetchExtraHoursOptions(studentId)
      .then((o) => {
        setOptions(o);
        const ids = (preselect.current ?? []).map(String);
        if (ids.length) setChosen((o.courses ?? []).filter((c) => ids.includes(String(c._id))).map((c) => ({ id: c._id, hours: c.creditHours })));
      })
      .catch((err) => setError(errorMessage(err)))
      .finally(() => setLoading(false));
  }, [studentId]);

  const byId = useMemo(() => new Map((options?.courses ?? []).map((c) => [c._id, c])), [options]);
  const rows = chosen.map((ch) => byId.get(ch.id) && { ...byId.get(ch.id), hours: ch.hours }).filter(Boolean);
  const hours = rows.reduce((s, c) => s + (c.hours || 0), 0);
  const total = rows.reduce((s, c) => s + (c.hours || 0) * c.pricePerHour, 0);
  const badHours = rows.some((c) => !Number.isInteger(c.hours) || c.hours < 1 || c.hours > c.creditHours);
  const limits = options?.limits;
  const draft = options?.draft;
  // Req 63: how many extra hours the chosen courses really need = draft + courses to add - what is already covered
  const neededWith = (list) => (draft ? draft.draftHours + list.filter((c) => !c.inDraft).reduce((n, c) => n + c.creditHours, 0) - draft.covered : 0);
  // Req 60: the humanities of a bachelor schedule are extra hours on their own (all their hours, outside the "3 h above" limit);
  // only the other courses are held to req 63's "beyond the allowance" rule, with the humanities' hours counted as covered
  const humaRows = rows.filter((c) => c.bachelorHuma);
  const restRows = rows.filter((c) => !c.bachelorHuma);
  const humaHours = humaRows.reduce((s, c) => s + (c.hours || 0), 0);
  const restHours = hours - humaHours;
  const needed = restRows.length ? neededWith(restRows) - humaHours : humaHours;
  const adding = restRows.some((c) => !c.inDraft);
  const over = limits && restHours > limits.available;
  const humaPartial = humaRows.find((c) => c.hours !== c.creditHours);
  const problem = !rows.length
    ? ''
    : humaPartial
      ? `${humaPartial.code} is taken with the bachelor project: ask for all ${humaPartial.creditHours} hours.`
      : !restRows.length
        ? ''
        : needed <= 0
      ? 'These courses fit within the allowance: add them to the draft directly, no extra hours are needed.'
      : needed > (limits?.available ?? 0)
        ? `This needs ${needed} extra hours but only ${limits.available} are allowed.`
        : restHours > needed
          ? `Only ${needed} h go beyond the allowance: ask for at most ${needed}.`
          : adding && restHours < needed
            ? `Adding these courses needs all ${needed} extra hours.`
            : '';
  const choices = (options?.courses ?? [])
    .filter((c) => !chosen.some((ch) => ch.id === c._id))
    .map((c) => ({
      value: c._id,
      label: `${c.code} · ${c.name} · ${c.inDraft ? 'in draft' : 'to add'}${c.isMandatory ? ', mandatory' : ''} · up to ${c.creditHours} h · ${KIND_LABEL[c.kind]} (${money(c.pricePerHour)}/h)`,
    }));

  // A new course starts with the hours it needs: what goes beyond the allowance, capped by its credit hours
  const add = (id) => {
    const c = byId.get(id);
    if (c) {
      const need = neededWith([...restRows, c]) - humaHours - restHours;
      setChosen((cur) => [...cur, { id, hours: c.bachelorHuma ? c.creditHours : Math.max(1, Math.min(c.creditHours, need)) }]);
    }
    setPick('');
  };
  const setHours = (id, value) => setChosen((cur) => cur.map((ch) => (ch.id === id ? { ...ch, hours: value === '' ? '' : Number(value) } : ch)));

  const send = async () => {
    setBusy(true);
    setError('');
    try {
      const created = await createExtraHoursRequest(studentId, chosen.map((ch) => ({ course: ch.id, hours: ch.hours })));
      onCreated(created);
    } catch (err) {
      setError(errorMessage(err));
    } finally {
      setBusy(false);
    }
  };

  const blocked = limits?.onProbation || options?.hasPending;
  // step 2 is only open when extra hours can be asked for (the same rule that used to show the course part)
  const canCourses = Boolean(limits) && !blocked && draft?.editable && limits.available > 0 && needsExtra(options);
  return (
    <Modal
      open={open}
      onClose={onClose}
      icon="plus"
      title="Request Extra Hours"
      description="For one of your advising students, this term."
      width={580} // the same width on both steps
      className="m08-ehm"
      footer={
        <>
          <span className="m08-ehm__count">{`Step ${step} of ${STEPS.length}`}</span>
          {step === 1 ? (
            <>
              <Button variant="ghost" onClick={onClose}>
                Cancel
              </Button>
              <Button variant="primary" disabled={!canCourses} onClick={() => setStep(2)}>
                Next: courses
              </Button>
            </>
          ) : (
            <>
              <Button variant="ghost" onClick={() => setStep(1)}>
                Back
              </Button>
              <Button variant="primary" icon="send" loading={busy} disabled={!rows.length || over || blocked || badHours || Boolean(problem)} onClick={send}>
                Send request
              </Button>
            </>
          )}
        </>
      }
    >
      <Stepper step={step} />
      {/* Step 1: the student and their hours. Before a student is chosen the pop-up holds just the one field, with room
          under it (PICK_BODY) so the student list (STUDENT_LIST tall, it scrolls) opens INSIDE the pop-up; it may cover
          the buttons while open. Step 2: the courses and the total. */}
      <div className="ot-col" style={{ gap: 'var(--space-4)', minHeight: step === 1 && !studentId && students?.length > 0 ? PICK_BODY : undefined }}>
        {step === 1 && !students && !error && <Spinner />}
        {step === 1 && students && students.length === 0 && <EmptyState icon="users" title="No advising students" description="You have no advising students assigned to you." />}
        {step === 1 && students?.length > 0 && (
          <Select
            label="Student"
            placeholder="Choose a student…"
            value={studentId}
            onChange={setStudentId}
            options={students.map((s) => ({ value: s._id, label: `${s.fullName} (${s.studentId}) · semester ${s.semester}` }))}
            menuHeight={STUDENT_LIST}
          />
        )}

<<<<<<< Updated upstream
        {step === 1 && loading && <Spinner />}
        {step === 1 && limits && <HoursSummary options={options} />}
        {step === 2 && canCourses && (
=======
        {loading && <Spinner />}
        {limits && (
          <>
            <HoursSummary options={options} />
            {!blocked && draft?.editable && (limits.available > 0 || hasBachelorHuma(options)) && needsExtra(options) && (
>>>>>>> Stashed changes
              <>
                <Select label="Add a course" placeholder="Choose a course…" value={pick} onChange={add} options={choices} />
                {rows.length === 0 ? (
                  <EmptyState icon="book" title="No courses yet" description="Add the courses the extra hours are for." />
                ) : (
                  <div className="m08-eh-lines" role="table" aria-label="Requested courses">
                    <div className="m08-eh-line is-head" role="row">
                      <span>Course</span>
                      <span />
                      <span>Hours</span>
                      <span className="is-num">Per hour</span>
                      <span className="is-num">Subtotal</span>
                      <span />
                    </div>
                    {rows.map((c) => (
                      <div className="m08-eh-line" role="row" key={c._id}>
                        <span className="m08-eh-course">
                          <b>{c.code}</b>
                          <small>{c.name}</small>
                        </span>
                        <span className="m08-eh-tags">
                          <Badge tone={c.inDraft ? 'neutral' : 'purple'}>{c.inDraft ? (c.bachelorHuma ? 'In draft · bachelor project' : c.isMandatory ? 'In draft · mandatory' : 'In draft') : 'To add'}</Badge>
                          <Badge tone={c.kind === 'repeated' ? 'warning' : 'info'}>{KIND_LABEL[c.kind]}</Badge>
                        </span>
                        <span>
                          <TextField
                            type="number"
                            min={1}
                            max={c.creditHours}
                            step={1}
                            width={60}
                            aria-label={`Hours of ${c.code}`}
                            value={c.hours}
                            error={c.hours !== '' && (c.hours < 1 || c.hours > c.creditHours) ? `1–${c.creditHours}` : undefined}
                            onChange={(e) => setHours(c._id, e.target.value)}
                          />
                        </span>
                        <span className="is-num m08-eh-muted">{money(c.pricePerHour)}</span>
                        <span className="is-num m08-eh-sub">{money((c.hours || 0) * c.pricePerHour)}</span>
                        <span className="is-num">
                          <IconButton icon="trash" label={`Remove ${c.code}`} tone="danger" onClick={() => setChosen((cur) => cur.filter((ch) => ch.id !== c._id))} />
                        </span>
                      </div>
                    ))}
                  </div>
                )}
                <div className="m08-eh-total">
                  <span className={over || problem ? 'is-bad' : 'm08-eh-muted'}>
                    {over ? `${hours} h is more than the ${limits.available} h left` : problem || (rows.length ? `${hours} extra ${hours === 1 ? 'hour' : 'hours'} (${restRows.length ? `${needed} needed beyond the allowance` : 'bachelor project humanities'})` : '')}
                  </span>
                  <span className="m08-eh-total__sum">
                    <small>Total</small>
                    <b>{money(total)}</b>
                  </span>
                </div>
              </>
        )}
        {error && <Alert tone="danger">{error}</Alert>}
      </div>
    </Modal>
  );
}
