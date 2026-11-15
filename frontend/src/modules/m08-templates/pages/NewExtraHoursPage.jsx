import { useEffect, useMemo, useState } from 'react';
import { useNavigate, useSearchParams } from 'react-router-dom';
import { Alert, Badge, Button, EmptyState, Facts, IconButton, PageHeader, SearchBar, Section, Spinner, Stepper, TextField, useToast } from '../../../components/ui';
import { errorMessage } from '../../../api/client';
import { createExtraHoursRequest, fetchExtraHoursOptions, fetchExtraHoursStudents } from '../api';
import { KIND_LABEL, money } from '../extraHours';

const STEPS = ['Student', 'Courses and hours', 'Review and send'];

/**
 * One sentence saying whether extra hours can be asked for and why (most blocking reason first),
 * and the breakdown that adds up: allowance + extra hours already granted = most allowed, and the draft.
 */
function eligibility(options) {
  const { limits, draft, student, hasPending } = options;
  const name = student.fullName;
  const first = name.split(' ')[0];
  const refs = limits.usedBy.map((u) => `${u.reference ?? 'a request'} (${u.settlementStatus ?? u.decision})`).join(', ');

  if (limits.onProbation) return { tone: 'danger', title: 'Extra hours are not allowed', text: `${name} is on probation, so extra hours can't be requested.` };
  if (hasPending) return { tone: 'warning', title: 'A request is already waiting', text: `${name} already has a request waiting for the coordinator. Withdraw it or wait for the decision.` };
  if (!draft.exists) return { tone: 'warning', title: 'No draft schedule yet', text: `Create ${name}'s draft schedule first. Extra hours are only for courses that don't fit in the allowance.` };
  if (!draft.editable) return { tone: 'warning', title: 'Schedule already processed', text: `${name}'s schedule is processed. Reopen it before asking for extra hours.` };
  if (limits.available === 0)
    return {
      tone: 'warning',
      title: 'No extra hours left',
      text:
        limits.alreadyRequested > 0
          ? `${first} already has ${limits.alreadyRequested} extra hours this term (${refs}). That is the most allowed.`
          : `${first}'s allowance is already the most allowed (${limits.maxAllowed} h).`,
    };
  if (draft.draftHours > draft.covered) {
    const over = draft.draftHours - draft.covered;
    if (over > limits.available)
      return { tone: 'warning', title: 'The draft is too full', text: `${first}'s draft is ${over} h over the allowance, but only ${limits.available} extra hours can be granted. Remove ${over - limits.available} h from the draft first.` };
    return { ok: true, text: `${first}'s draft is ${over} h over the ${draft.covered} h allowed. You can ask for up to ${over} extra ${over === 1 ? 'hour' : 'hours'}, or add a course that doesn't fit.` };
  }
  return { ok: true, text: `${first}'s draft has ${draft.covered - draft.draftHours} h free. Add courses that fit to the draft directly; extra hours are only for a course that doesn't fit.` };
}

/**
 * Req 83 (Advisor): request extra credit hours for one of my advising students, step by step
 * (it collects new information, so it is a page, not a pop-up).
 * 1 Student: pick one of my advising students; we show whether extra hours are possible and why.
 * 2 Courses and hours: following req 63, extra hours only cover what goes BEYOND the allowance (mandatory courses use
 *   it first), so the courses offered are the draft's other courses ("In draft") and eligible courses not in it yet
 *   ("To add"). Each gets 1 up to its credit hours; a live summary shows needed hours and the total.
 * 3 Review and send. Every rule and price is checked again by the server.
 * ?student=<id> starts on step 2 for that student.
 */
export default function NewExtraHoursPage() {
  const toast = useToast();
  const navigate = useNavigate();
  const [params] = useSearchParams();
  const [step, setStep] = useState(0);
  const [students, setStudents] = useState(null);
  const [search, setSearch] = useState('');
  const [studentId, setStudentId] = useState(params.get('student') ?? '');
  const [options, setOptions] = useState(null);
  const [loading, setLoading] = useState(false);
  const [chosen, setChosen] = useState([]); // [{ id, hours }]
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState('');

  useEffect(() => {
    fetchExtraHoursStudents()
      .then(setStudents)
      .catch((err) => setError(errorMessage(err)));
  }, []);

  useEffect(() => {
    if (!studentId) return;
    setLoading(true);
    setOptions(null);
    setChosen([]);
    setError('');
    fetchExtraHoursOptions(studentId)
      .then(setOptions)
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
  const status = options ? eligibility(options) : null;
  const canAsk = Boolean(status?.ok && limits.available > 0);
  // Req 63: how many extra hours the chosen courses really need = draft + courses to add - what is already covered
  const neededWith = (list) => (draft ? draft.draftHours + list.filter((c) => !c.inDraft).reduce((n, c) => n + c.creditHours, 0) - draft.covered : 0);
  const needed = neededWith(rows);
  const adding = rows.some((c) => !c.inDraft);
  const problem = !rows.length
    ? 'Choose at least one course.'
    : badHours
      ? 'Each course needs between 1 and its credit hours.'
      : needed <= 0
        ? 'These courses fit within the allowance: add them to the draft directly.'
        : needed > limits.available
          ? `This needs ${needed} extra hours but only ${limits.available} are allowed.`
          : hours > needed
            ? `Only ${needed} h go beyond the allowance: ask for at most ${needed}.`
            : adding && hours < needed
              ? `Adding these courses needs all ${needed} extra hours.`
              : '';

  const toggleCourse = (c) => {
    if (chosen.some((ch) => ch.id === c._id)) return setChosen((cur) => cur.filter((ch) => ch.id !== c._id));
    // A new course starts with the hours it needs: what goes beyond the allowance, capped by its credit hours
    const need = neededWith([...rows, c]) - hours;
    return setChosen((cur) => [...cur, { id: c._id, hours: Math.max(1, Math.min(c.creditHours, need)) }]);
  };
  const setHours = (id, value) => setChosen((cur) => cur.map((ch) => (ch.id === id ? { ...ch, hours: value === '' ? '' : Number(value) } : ch)));

  const send = async () => {
    setBusy(true);
    setError('');
    try {
      const created = await createExtraHoursRequest(studentId, chosen.map((ch) => ({ course: ch.id, hours: ch.hours })));
      toast(`Request ${created.reference} sent to the coordinator`);
      navigate('/extra-hours-requests');
    } catch (err) {
      setError(errorMessage(err));
    } finally {
      setBusy(false);
    }
  };

  const student = students?.find((s) => s._id === studentId) ?? options?.student;
  const q = search.trim().toLowerCase();
  const shownStudents = (students ?? []).filter((s) => !q || `${s.fullName} ${s.studentId}`.toLowerCase().includes(q));

  const summary = limits && (
    <aside className="ot-col ot-sticky">
      <h2 className="ot-subtitle">{student?.fullName}</h2>
      <Facts
        rows={[
          { label: `Allowance (semester ${options.student.semester})`, value: `${limits.standardAllowance} h` },
          limits.alreadyRequested > 0 && { label: 'Extra hours already this term', value: `+ ${limits.alreadyRequested} h` },
          { label: 'Most allowed', value: `${limits.maxAllowed} h`, total: true },
          draft.exists && { label: 'Draft schedule', value: `${draft.draftHours} h` },
          step > 0 && { label: 'Asked for', value: `${hours} h` },
          step > 0 && rows.length > 0 && { label: 'Needed beyond the allowance', value: `${Math.max(0, needed)} h` },
          step > 0 && { label: 'Total', value: money(total), total: true },
        ]}
      />
      <span className="ot-muted ot-text-xs">
        {limits.graduatingWithinYear ? 'Graduating within one year: up to 34 h.' : 'Not graduating within one year: allowance + 3 h.'}
      </span>
    </aside>
  );

  return (
    <div className="ot-steppage">
      <PageHeader title="Request extra hours" breadcrumbs={[{ label: 'Extra-hours requests', to: '/extra-hours-requests' }, { label: 'New request' }]} />
      <Stepper steps={STEPS} current={step} />

      {/* ---- Step 1: student ---- */}
      {step === 0 && (
        <Section title="Which student?">
          {!students && !error && <Spinner />}
          {students?.length === 0 && <EmptyState icon="users" title="No advising students" description="You have no advising students assigned to you." />}
          {students?.length > 6 && <SearchBar value={search} onSearch={setSearch} placeholder="Search by name or student ID" />}
          <div className="ot-grid ot-grid--2" role="radiogroup" aria-label="Student">
            {shownStudents.map((s) => (
              <button key={s._id} type="button" role="radio" aria-checked={s._id === studentId} className="ot-option" onClick={() => setStudentId(s._id)}>
                <span className="ot-stack ot-grow">
                  <span className="ot-semibold">{s.fullName}</span>
                  <span className="ot-muted ot-text-sm">
                    {s.studentId} · Semester {s.semester}
                  </span>
                </span>
              </button>
            ))}
          </div>
          {loading && <Spinner label="Checking the rules…" />}
          {status &&
            (status.ok ? (
              <Alert tone="info" title={`${student?.fullName} can get up to ${limits.available} extra hours`}>
                {status.text}
              </Alert>
            ) : (
              <Alert tone={status.tone} title={status.title}>
                {status.text}
              </Alert>
            ))}
        </Section>
      )}

      {/* ---- Step 2: courses and hours ---- */}
      {step === 1 && options && (
        <div className="ot-grid ot-grid--3 ot-gap-6 ot-start">
          <div className="ot-col ot-gap-5 ot-span-2">
            <Section title="Choose the courses" description={status.text}>
              {options.courses.length === 0 ? (
                <EmptyState icon="book" title="No courses to ask extra hours for" description="Every course in the draft is mandatory and fits in the allowance." />
              ) : (
                <div className="ot-col ot-gap-2">
                  {options.courses.map((c) => {
                    const on = chosen.some((ch) => ch.id === c._id);
                    return (
                      <button key={c._id} type="button" aria-pressed={on} className="ot-option" onClick={() => toggleCourse(c)}>
                        <input type="checkbox" checked={on} readOnly tabIndex={-1} className="ot-check-input" />
                        <span className="ot-stack ot-grow">
                          <span className="ot-semibold">
                            {c.code} {c.name}
                          </span>
                          <span className="ot-muted ot-text-sm">
                            Up to {c.creditHours} h · {money(c.pricePerHour)} per hour
                          </span>
                        </span>
                        <Badge tone={c.inDraft ? 'neutral' : 'purple'}>{c.inDraft ? (c.isMandatory ? 'In draft, mandatory' : 'In draft') : 'To add'}</Badge>
                        <Badge tone={c.kind === 'repeated' ? 'warning' : 'info'}>{KIND_LABEL[c.kind]}</Badge>
                      </button>
                    );
                  })}
                </div>
              )}
            </Section>

            {rows.length > 0 && (
              <Section title="Hours for each course">
                <div className="ot-col ot-gap-2">
                  {rows.map((c) => (
                    <div key={c._id} className="ot-row ot-nowrap-row">
                      <span className="ot-grow ot-semibold">{c.code}</span>
                      <TextField
                        type="number"
                        min={1}
                        max={c.creditHours}
                        step={1}
                        width={96}
                        aria-label={`Hours of ${c.code}`}
                        value={c.hours}
                        error={c.hours !== '' && (c.hours < 1 || c.hours > c.creditHours) ? `1 to ${c.creditHours}` : undefined}
                        onChange={(e) => setHours(c._id, e.target.value)}
                      />
                      <span className="ot-tabular ot-right ot-nowrap">{money((c.hours || 0) * c.pricePerHour)}</span>
                      <IconButton icon="trash" label={`Remove ${c.code}`} tone="danger" onClick={() => toggleCourse(c)} />
                    </div>
                  ))}
                </div>
              </Section>
            )}
            {problem && rows.length > 0 && <Alert tone="warning">{problem}</Alert>}
          </div>
          {summary}
        </div>
      )}

      {/* ---- Step 3: review ---- */}
      {step === 2 && options && (
        <div className="ot-grid ot-grid--3 ot-gap-6 ot-start">
          <Section title="Check and send" description="The coordinator decides; you and the student are notified." className="ot-span-2">
            <Facts
              rows={[
                ...rows.map((c) => ({ label: `${c.code} ${c.name} (${c.hours} h × ${money(c.pricePerHour)})`, value: money(c.hours * c.pricePerHour) })),
                { label: 'Total', value: money(total), total: true },
              ]}
            />
          </Section>
          {summary}
        </div>
      )}

      {error && <Alert tone="danger">{error}</Alert>}

      <div className="ot-steppage__foot">
        <Button variant="ghost" onClick={() => (step === 0 ? navigate('/extra-hours-requests') : setStep(step - 1))}>
          {step === 0 ? 'Cancel' : 'Back'}
        </Button>
        {step < 2 ? (
          <Button variant="primary" iconRight="arrowRight" className="ot-push" disabled={step === 0 ? !canAsk : Boolean(problem)} onClick={() => setStep(step + 1)}>
            Next
          </Button>
        ) : (
          <Button variant="primary" icon="send" className="ot-push" loading={busy} onClick={send}>
            Send request
          </Button>
        )}
      </div>
    </div>
  );
}
