import { useEffect, useMemo, useState } from 'react';
import { Alert, Button, Modal, useToast } from '../../../components/ui';
import { errorMessage } from '../../../api/client';
import { createExtraHoursRequest } from '../../m08-templates/api';
import { KIND_LABEL, money } from '../../m08-templates/extraHours';

/**
 * Req 83 (Advisor): request extra credit hours for the courses that don't fit, from Choose courses, in a centered pop-up (Modal). The same rules as
 * Requests › Extra hours (the existing GET options / POST create): probation = none; extra hours only cover what goes
 * beyond the allowance (req 63), so adding courses asks for exactly the hours they need beyond it; the server checks
 * every rule and price again.
 *   options    GET /templates/extra-hours/options/:studentId -> { student, limits, draft, courses, hasPending }
 *   codes      the codes of the "You can add" courses that don't fit · first: the one clicked (preselected)
 */
export default function ExtraHoursModal({ open, onClose, studentId, studentName, options, codes, first, onSent }) {
  const toast = useToast();
  const [picked, setPicked] = useState([]); // course ids
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState('');

  // the courses to add that don't fit, as the options API prices them
  const list = useMemo(() => (options?.courses ?? []).filter((c) => !c.inDraft && codes.includes(c.code)), [options, codes]);
  useEffect(() => {
    if (!open) return;
    const start = list.find((c) => c.code === first) ?? list[0];
    setPicked(start ? [start._id] : []);
    setError('');
  }, [open, list, first]);

  const limits = options?.limits;
  const draft = options?.draft;
  const chosen = list.filter((c) => picked.includes(c._id));
  const adding = chosen.reduce((n, c) => n + c.creditHours, 0);
  const total = (draft?.draftHours ?? 0) + adding; // the draft with these courses
  const needed = total - (draft?.covered ?? 0); // hours beyond what is covered
  // the needed hours, course by course (each up to its credit hours)
  let left = Math.max(0, needed);
  const rows = chosen.map((c) => {
    const hours = Math.min(c.creditHours, left);
    left -= hours;
    return { ...c, hours };
  });
  const hours = rows.reduce((n, r) => n + r.hours, 0);
  const cost = rows.reduce((n, r) => n + r.hours * r.pricePerHour, 0);

  let blocked = '';
  if (limits?.onProbation) blocked = "Students on probation can't get extra hours (req 83).";
  else if (options?.hasPending) blocked = `${studentName} already has a request waiting for the coordinator.`;
  // the explanation adds up: the draft, what the chosen courses add, the total, and the most allowed (all from the same values as the check)
  const codesText = chosen.map((c) => c.code).join(', ');
  const extraAllowed = (limits?.maxAllowed ?? 0) - (limits?.standardAllowance ?? 0);
  const problem = !chosen.length
    ? 'Pick at least one course.'
    : needed > (limits?.available ?? 0)
      ? `${studentName}'s draft is ${draft?.draftHours ?? 0} h. Adding ${codesText} (${adding} h${chosen.length > 1 ? ' in total' : ''}) would make ${total} h. The most allowed is ${limits?.maxAllowed ?? '—'} h (${limits?.standardAllowance ?? '—'} h + ${extraAllowed} h extra). Remove a course, or choose a shorter one.`
      : '';

  const send = async () => {
    setBusy(true);
    setError('');
    try {
      await createExtraHoursRequest(studentId, rows.filter((r) => r.hours > 0).map((r) => ({ course: r._id, hours: r.hours })));
      toast(`${chosen.map((c) => c.code).join(', ')} added to the draft with an extra-hours request · assign its groups next`);
      onSent?.();
    } catch (err) {
      setError(errorMessage(err));
    } finally {
      setBusy(false);
    }
  };

  return (
    <Modal
      open={open}
      onClose={() => !busy && onClose()}
      icon="plus"
      title={`Request Extra Hours for ${studentName}`}
      description="The course is added to the draft now: assign its groups as usual. The coordinator decides, and the student sees it only after paying or deferring it."
      width={560}
      footer={
        <>
          <Button variant="secondary" onClick={onClose} disabled={busy}>
            Cancel
          </Button>
          <Button variant="primary" icon="send" loading={busy} disabled={Boolean(blocked || problem || !options)} onClick={send}>
            Send request
          </Button>
        </>
      }
    >
      <div className="m06-eh m06-eh--modal">
        {!options ? (
          <p className="m06-cc-muted">Loading…</p>
        ) : blocked ? (
          <Alert tone="danger" title="Extra hours can't be requested">
            {blocked}
          </Alert>
        ) : (
          <>
            <dl className="m06-eh__stats" aria-label="Extra hours limits">
              <div>
                <dt>Standard allowance</dt>
                <dd>{`${limits.standardAllowance} h`}</dd>
              </div>
              <div>
                <dt>Most allowed</dt>
                <dd>{`${limits.maxAllowed} h`}</dd>
              </div>
              <div>
                <dt>Extra hours you can request</dt>
                <dd>{`${limits.available} h`}</dd>
              </div>
            </dl>

            <fieldset className="m06-eh__list">
              <legend>Courses that don't fit</legend>
              {list.length === 0 && <p className="m06-cc-muted">None of these courses can be requested.</p>}
              {list.map((c) => (
                <label key={c._id} className={`m06-eh__opt${picked.includes(c._id) ? ' is-on' : ''}`}>
                  <input type="checkbox" checked={picked.includes(c._id)} onChange={() => setPicked((cur) => (cur.includes(c._id) ? cur.filter((x) => x !== c._id) : [...cur, c._id]))} />
                  <span className="m06-eh__what">
                    <strong className="ot-mono">{c.code}</strong>
                    {c.name && <span className="m06-eh__name">{c.name}</span>}
                  </span>
                  <span className="m06-eh__meta">{`${c.creditHours} h · ${KIND_LABEL[c.kind]?.toLowerCase() ?? c.kind} course · ${money(c.pricePerHour)}/h`}</span>
                </label>
              ))}
            </fieldset>

            <div className="m06-eh__total">
              <strong>{`+${hours} h · ${money(cost)}`}</strong>
              {hours < adding && <span className="m06-cc-muted">{`Only the ${hours} h beyond the allowance are requested.`}</span>}
            </div>
            {problem && chosen.length > 0 && (
              <p className="m06-eh__err" role="alert">
                {problem}
              </p>
            )}
            {error && (
              <Alert tone="danger" title="Not sent">
                {error}
              </Alert>
            )}
          </>
        )}
      </div>
    </Modal>
  );
}
