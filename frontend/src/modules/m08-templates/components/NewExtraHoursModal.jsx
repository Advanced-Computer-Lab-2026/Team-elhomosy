import { useEffect, useMemo, useState } from 'react';
import { Alert, Badge, Button, DataTable, EmptyState, IconButton, Modal, NameCell, Select, Spinner, TextField } from '../../../components/ui';
import { errorMessage } from '../../../api/client';
import { createExtraHoursRequest, fetchExtraHoursOptions, fetchExtraHoursStudents } from '../api';
import { KIND_LABEL, money } from '../extraHours';

/** One line of the hours breakdown: label on the left, hours and a short note on the right. */
function Line({ label, hours, note, strong = false }) {
  return (
    <div className="ot-row" style={{ justifyContent: 'space-between', flexWrap: 'nowrap', gap: 'var(--space-3)', fontSize: 14, fontWeight: strong ? 600 : 400 }}>
      <span>{label}</span>
      <span style={{ textAlign: 'right', fontVariantNumeric: 'tabular-nums' }}>
        {hours} h{note && <span className="ot-muted" style={{ fontWeight: 400, fontSize: 13 }}> · {note}</span>}
      </span>
    </div>
  );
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
      text = `${first}'s draft has ${draft.draftHours} h, ${over} h more than the ${draft.covered} h allowed. You can ask for up to ${over} extra ${over === 1 ? 'hour' : 'hours'}.`;
    }
  } else {
    const free = draft.covered - draft.draftHours;
    text = `${first}'s draft has ${draft.draftHours} h of the ${draft.covered} h allowed, so ${free} h are still free. Add courses that fit to the draft directly; extra hours are only for a course that doesn't fit.`;
  }

  const showBreakdown = !limits.onProbation && draft.exists;
  return (
    <div className="ot-col" style={{ gap: 'var(--space-3)' }}>
      {tone ? (
        <Alert tone={tone} title={title}>
          {text}
        </Alert>
      ) : (
        <p style={{ margin: 0, fontSize: 15, fontWeight: 600, lineHeight: 1.45 }}>{text}</p>
      )}
      {showBreakdown && (
        <div className="ot-col" style={{ gap: 6, padding: 'var(--space-3) var(--space-4)', border: '1px solid var(--border)', borderRadius: 'var(--radius-control)' }}>
          <Line label={`Allowance (semester ${student.semester})`} hours={limits.standardAllowance} />
          {limits.alreadyRequested > 0 && <Line label="Extra hours already this term" hours={`+ ${limits.alreadyRequested}`} note={refs} />}
          <div style={{ borderTop: '1px solid var(--border)' }} />
          <Line
            label="Most allowed"
            hours={limits.maxAllowed}
            note={limits.graduatingWithinYear ? 'graduating within one year: up to 34 h' : 'not graduating within one year: allowance + 3 h'}
            strong
          />
          <Line label="Draft schedule" hours={draft.draftHours} note={`${draft.mandatoryHours} h mandatory`} strong />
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
export default function NewExtraHoursModal({ open, onClose, onCreated }) {
  const [students, setStudents] = useState(null);
  const [studentId, setStudentId] = useState('');
  const [options, setOptions] = useState(null);
  const [loading, setLoading] = useState(false);
  const [chosen, setChosen] = useState([]); // [{ id, hours }]
  const [pick, setPick] = useState('');
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState('');

  useEffect(() => {
    if (!open) return;
    setStudentId('');
    setOptions(null);
    setChosen([]);
    setError('');
    fetchExtraHoursStudents()
      .then(setStudents)
      .catch((err) => setError(errorMessage(err)));
  }, [open]);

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
  // Req 63: how many extra hours the chosen courses really need = draft + courses to add - what is already covered
  const neededWith = (list) => (draft ? draft.draftHours + list.filter((c) => !c.inDraft).reduce((n, c) => n + c.creditHours, 0) - draft.covered : 0);
  const needed = neededWith(rows);
  const adding = rows.some((c) => !c.inDraft);
  const over = limits && hours > limits.available;
  const problem = !rows.length
    ? ''
    : needed <= 0
      ? 'These courses fit within the allowance: add them to the draft directly, no extra hours are needed.'
      : needed > (limits?.available ?? 0)
        ? `This needs ${needed} extra hours but only ${limits.available} are allowed.`
        : hours > needed
          ? `Only ${needed} h go beyond the allowance: ask for at most ${needed}.`
          : adding && hours < needed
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
      const need = neededWith([...rows, c]) - hours;
      setChosen((cur) => [...cur, { id, hours: Math.max(1, Math.min(c.creditHours, need)) }]);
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
  return (
    <Modal
      open={open}
      onClose={onClose}
      icon="plus"
      title="Request extra hours"
      description="For one of your advising students, this term."
      width={820}
      footer={
        <>
          <Button variant="ghost" onClick={onClose}>
            Cancel
          </Button>
          <Button variant="primary" icon="send" loading={busy} disabled={!rows.length || over || blocked || badHours || Boolean(problem)} onClick={send}>
            Send request
          </Button>
        </>
      }
    >
      <div className="ot-col" style={{ gap: 'var(--space-4)' }}>
        {!students && !error && <Spinner />}
        {students && students.length === 0 && <EmptyState icon="users" title="No advising students" description="You have no advising students assigned to you." />}
        {students?.length > 0 && (
          <Select
            label="Student"
            placeholder="Choose a student…"
            value={studentId}
            onChange={setStudentId}
            options={students.map((s) => ({ value: s._id, label: `${s.fullName} (${s.studentId}) · semester ${s.semester}` }))}
          />
        )}

        {loading && <Spinner />}
        {limits && (
          <>
            <HoursSummary options={options} />
            {!blocked && draft?.editable && limits.available > 0 && (
              <>
                <Select label="Add a course" placeholder="Choose a course…" value={pick} onChange={add} options={choices} />
                <DataTable
                  caption="Requested courses"
                  rows={rows}
                  empty={<EmptyState icon="book" title="No courses yet" description="Add the courses the extra hours are for." />}
                  columns={[
                    { key: 'course', header: 'Course', render: (c) => <NameCell name={c.code} sub={c.name} /> },
                    {
                      key: 'where',
                      header: 'Draft',
                      render: (c) => <Badge tone={c.inDraft ? 'neutral' : 'purple'}>{c.inDraft ? (c.isMandatory ? 'In draft · mandatory' : 'In draft') : 'To add'}</Badge>,
                    },
                    { key: 'kind', header: 'Type', render: (c) => <Badge tone={c.kind === 'repeated' ? 'warning' : 'info'}>{KIND_LABEL[c.kind]}</Badge> },
                    {
                      key: 'hours',
                      header: 'Hours',
                      align: 'right',
                      render: (c) => (
                        <TextField
                          type="number"
                          min={1}
                          max={c.creditHours}
                          step={1}
                          width={92}
                          aria-label={`Hours of ${c.code}`}
                          value={c.hours}
                          error={c.hours !== '' && (c.hours < 1 || c.hours > c.creditHours) ? `1–${c.creditHours}` : undefined}
                          onChange={(e) => setHours(c._id, e.target.value)}
                        />
                      ),
                    },
                    { key: 'price', header: 'Price / hour', align: 'right', render: (c) => money(c.pricePerHour) },
                    { key: 'subtotal', header: 'Subtotal', align: 'right', render: (c) => money((c.hours || 0) * c.pricePerHour) },
                    { key: 'x', header: '', align: 'right', render: (c) => <IconButton icon="trash" label={`Remove ${c.code}`} tone="danger" onClick={() => setChosen((cur) => cur.filter((ch) => ch.id !== c._id))} /> },
                  ]}
                />
                <div className="ot-row" style={{ justifyContent: 'space-between' }}>
                  <span className={over || problem ? '' : 'ot-muted'} style={{ fontSize: 13, color: over || problem ? 'var(--danger)' : undefined }}>
                    {over ? `${hours} h is more than the ${limits.available} h left` : problem || `${hours} extra ${hours === 1 ? 'hour' : 'hours'} (${needed} needed beyond the allowance)`}
                  </span>
                  <strong style={{ fontSize: 15 }}>Total {money(total)}</strong>
                </div>
              </>
            )}
          </>
        )}
        {error && <Alert tone="danger">{error}</Alert>}
      </div>
    </Modal>
  );
}
