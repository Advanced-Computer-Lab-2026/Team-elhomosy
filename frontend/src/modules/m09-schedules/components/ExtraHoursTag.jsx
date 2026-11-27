import '../my-week.css';

/**
 * STAFF ONLY: a course added to an advising schedule WITH its extra-hours request (reqs 83, 87, 91, 92, 102).
 *   extraHours: { reference, status, settlementStatus, state: 'pending' | 'active' | 'gone' } from the API (null = a normal course)
 * Pending  -> "Pending extra hours · EH-0056 · Waiting for approval" (amber)    the student doesn't see the course yet
 * Active   -> "Extra hours · EH-0053 · Deferred" (muted)                         settled: the student sees it
 * Gone     -> "Extra hours revoked · EH-0055" (red)                             refunded / cancelled after processing: reopen to remove
 */
export const extraHoursLabel = (eh) =>
  eh.state === 'gone'
    ? 'Revoked'
    : eh.state === 'active'
      ? eh.settlementStatus === 'Deferred to Next Installment' ? 'Deferred' : 'Paid'
      : eh.status === 'pending'
        ? 'Waiting for approval'
        : eh.settlementStatus === 'Failed'
          ? 'Payment failed'
          : 'Awaiting payment';

export default function ExtraHoursTag({ extraHours: eh }) {
  if (!eh) return null;
  const ref = eh.reference ?? 'extra hours';
  const text =
    eh.state === 'pending'
      ? `Pending extra hours · ${ref} · ${extraHoursLabel(eh)}`
      : eh.state === 'gone'
        ? `Extra hours revoked · ${ref}`
        : `Extra hours · ${ref} · ${extraHoursLabel(eh)}`;
  return <span className={`m09-ehtag is-${eh.state}`}>{text}</span>;
}
