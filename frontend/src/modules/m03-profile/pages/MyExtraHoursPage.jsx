import { useEffect, useId, useRef, useState } from 'react';
import { useSearchParams } from 'react-router-dom';
import api, { errorMessage } from '../../../api/client';
import { PageHeader, Button, ConfirmDialog, DataTable, EmptyState, Pagination, Spinner, StatusBadge, Tabs, Alert, Icon, Modal, useFitRows, useToast } from '../../../components/ui';
import { toneForStatus } from '../../../config/statusTones';
import ExtraHoursStatusPath from '../components/ExtraHoursStatusPath';
import PaymentDocumentModal from '../components/PaymentDocumentModal';
import { PAYMENT_METHOD_LABELS, SETTLEMENT_OPTION_LABELS, FINANCIAL_STATUS_LABELS } from '../labels';
import '../house.css';
import { assistTarget } from '../../../assistant/driver/assistId';
import '../my-extra-hours.css';
import { formatMoney as money } from '../../../utils/format';

/**
 * The advising student's extra hours requests, showing only what reqs 88, 90-95 and 97 need (the wallet history,
 * req 89, stays on the Wallet page):
 *  The shared PageHeader holds the title (as on Students); one white card below it fills the content area.
 *  Two text tabs (?tab=topay|past; default To pay while anything awaits a choice, else Past requests):
 *  To pay   one block per request Awaiting Payment Choice: its courses and total (req 88), step 1 = two tiles
 *           (radio inputs) Pay now / Add to my next installment, saved with PATCH /choice (req 90; it stays awaiting
 *           until confirmed), step 2 = pay from the wallet or with PayPal (req 91; PayPal returns here with
 *           ?record=&paypal=, a failed / cancelled attempt can be retried, req 93) or confirm the next installment
 *           (req 92). Step 2 is always shown (disabled until a choice) and keeps one height, so the card never jumps.
 *  Past requests  one hairline row each on a fixed grid (number · hours · total · short status · chevron); a row
 *           opens a pop-up (?request=): number, full status and total, its courses if it was approved (req 88), its
 *           payment / deferred-charge records (req 97) with the receipt or deferred confirmation (req 94, the
 *           existing PaymentDocumentModal), and its status history as a vertical timeline (req 95).
 * All requests and payments are loaded at once (limit 100): a student has only a few.
 */

const LIMIT = 100;
const KIND_LABELS = { repeated: 'Repeated', new: 'New course' };
const AWAITING_CHOICE = 'Awaiting Payment Choice';
const DECISION_LABELS = { approved: 'Approved', paid: 'Paid', rejected: 'Rejected' };


const hoursOf = (r) => (r.courses ?? []).reduce((sum, c) => sum + c.creditHours, 0);
const statusOf = (r) => r.settlementStatus ?? DECISION_LABELS[r.status] ?? r.status;
const plural = (n, word) => `${n} ${word}${n === 1 ? '' : 's'}`;
const isAwaiting = (r) => r.settlementStatus === AWAITING_CHOICE;
const TABS = [
  { value: 'topay', label: 'To Pay' },
  { value: 'past', label: 'Past Requests' },
];

/**
 * Req 90: pick pay now or next installment. The choice can change until it is confirmed,
 * so the request stays Awaiting Payment Choice here.
 * Req 92: confirm the next installment, which creates the deferred charge.
 * Req 91: pay now from the wallet.
 */
const CONFIRMATIONS = {
  installment: {
    url: (id) => `/profile/my-extra-hours/${id}/confirm-installment`,
    title: (amount) => `Add ${money(amount)} to Your Next Installment?`,
    body: 'Your extra hours become active now. Nothing is charged today.',
    done: 'Added to your next installment',
  },
  wallet: {
    url: (id) => `/profile/my-extra-hours/${id}/pay-wallet`,
    title: (amount) => `Pay ${money(amount)} from Your Wallet?`,
    body: "Your extra hours become active once it's paid.",
    done: 'Paid from your wallet',
  },
};

/**
 * Reqs 91, 93: start (or retry) a PayPal sandbox payment and send the student to PayPal's page.
 * PayPal sends them back to /my-extra-hours?record=…&paypal=return|cancel, where the page finishes it.
 */
async function startCardPayment(requestId) {
  const { data } = await api.post(`/profile/my-extra-hours/${requestId}/pay-gateway`);
  window.location.assign(data.approveUrl);
}

/** Req 94: a paid payment has a receipt; an outstanding deferred charge has a deferred confirmation. Others have none. */
const documentLabel = (r) => {
  if (r.settlementOption === 'pay_now' && ['paid', 'refunded'].includes(r.status)) return 'Receipt';
  if (r.settlementOption === 'next_installment' && r.status === 'outstanding') return 'Deferred confirmation';
  return null;
};
const longDate = (d) => (d ? new Date(d).toLocaleDateString('en-GB', { day: 'numeric', month: 'short', year: 'numeric' , timeZone: 'Africa/Cairo' }) : null);
/**
 * Req 97: a record's second line: settlement option · method or installment · date, then for a failed / cancelled
 * PayPal attempt its reason ("Pay now · PayPal · 21 Feb 2026 · Card declined (sandbox)").
 * The date is when it was paid / confirmed, or when the attempt started.
 */
const recordLine = (r, reason) =>
  [
    SETTLEMENT_OPTION_LABELS[r.settlementOption],
    r.settlementOption === 'pay_now' ? PAYMENT_METHOD_LABELS[r.method] : r.installment?.label,
    longDate(r.paidAt ?? r.confirmedAt ?? r.createdAt),
    r.settlementOption === 'pay_now' && ['failed', 'cancelled'].includes(r.status) ? reason : null,
  ]
    .filter(Boolean)
    .join(' · ');

/**
 * The reasons of a request's failed / cancelled records, by record reference. The payment list has no history, so
 * they come from the request's history (GET …/history: each record event carries its reference and note).
 */
function useRecordReasons(requestId) {
  const [reasons, setReasons] = useState({});
  useEffect(() => {
    let alive = true;
    api
      .get(`/profile/extra-hours-requests/${requestId}/history`)
      .then(({ data }) => {
        if (!alive) return;
        const found = {};
        for (const e of data.events ?? []) if (e.reference && e.note && ['Failed', 'Cancelled'].includes(e.label)) found[e.reference] = e.note;
        setReasons(found);
      })
      .catch(() => {}); // the line just has no reason
    return () => {
      alive = false;
    };
  }, [requestId]);
  return reasons;
}

/* ------------------------------------------------------------------ shared pieces */

/** Req 88: the courses as hairline rows, then the total (left out in the pop-up, whose header shows it). */
function CourseLines({ request, showTotal = true }) {
  const courses = request.courses ?? []; // older requests have no itemized courses
  return (
    <>
      {courses.length > 0 ? (
        <div className="m03-x-lines" role="table" aria-label={`Courses in ${request.reference ?? 'this request'}`}>
          <div className="m03-x-line m03-x-line--head" role="row">
            <span role="columnheader">Course</span>
            <span role="columnheader" />
            <span role="columnheader">Hours</span>
            <span role="columnheader">Price / h</span>
            <span role="columnheader">Subtotal</span>
          </div>
          {courses.map((c) => (
            <div key={`${c.course?._id}-${c.kind}`} className="m03-x-line" role="row">
              <span className="m03-x-line__code" role="cell">
                {c.course?.code ?? '—'}
              </span>
              <span className="m03-x-line__main" role="cell">
                <span className="m03-x-line__name">{c.course?.name ?? 'Deleted course'}</span>
                <span className="m03-x-line__kind">{KIND_LABELS[c.kind] ?? c.kind}</span>
              </span>
              <span className="m03-x-line__num" role="cell">
                {c.creditHours}
              </span>
              <span className="m03-x-line__num" role="cell">
                {money(c.pricePerHour)}
              </span>
              <span className="m03-x-line__num m03-x-line__sub" role="cell">
                {money(c.subtotal)}
              </span>
            </div>
          ))}
        </div>
      ) : (
        <p className="m03-x-muted">This request has no itemized courses.</p>
      )}
      {showTotal && (
        <div className="m03-x-total">
          <span>
            Total <b>{plural(hoursOf(request), 'credit hour')}</b>
          </span>
          <strong>{money(request.amount)}</strong>
        </div>
      )}
    </>
  );
}

/* ------------------------------------------------------------------ To pay */

/** Req 93: the last PayPal attempt failed or was cancelled: one line with Retry. */
function FailedAttempt({ attempt, requestId }) {
  const [retrying, setRetrying] = useState(false);
  const [error, setError] = useState('');
  const what = attempt.status === 'failed' ? 'failed' : 'was cancelled';

  const retry = async () => {
    setRetrying(true);
    setError('');
    try {
      await startCardPayment(requestId); // leaves the page on success
    } catch (err) {
      setError(errorMessage(err));
      setRetrying(false);
    }
  };

  return (
    <div className="m03-x-failed" role="status">
      <Icon name="alert" size={15} />
      <span>
        Last PayPal attempt ({attempt.reference}) {what}
        {attempt.status === 'failed' && attempt.reason ? `: ${attempt.reason}` : '. Nothing was charged.'}
      </span>
      <button type="button" className="m03-x-failed__retry" disabled={retrying} onClick={retry}>
        {retrying ? 'Opening PayPal…' : 'Retry'}
      </button>
      {error && <span className="m03-x-failed__error">{error}</span>}
    </div>
  );
}

const TILES = [
  { value: 'pay_now', title: 'Pay now', text: 'From your wallet or with PayPal', icon: 'wallet' },
  { value: 'next_installment', title: 'Add to my next installment', text: 'Added to your next university installment', icon: 'calendar' },
];

/** Reqs 88, 90-93: one request waiting for the student's payment choice. */
function ToPayBlock({ request, walletBalance, startOn = null, onSettled }) {
  const toast = useToast();
  const name = useId();
  // Nothing is selected when the page opens, even if an option was saved before (PATCH /choice keeps the last
  // click on the server). Only right after a failed / cancelled PayPal attempt does it start on Pay now (startOn),
  // so the "Last PayPal attempt… Retry" line is shown (req 93).
  const [chosen, setChosen] = useState(startOn);
  const [saving, setSaving] = useState(false);
  const [confirming, setConfirming] = useState(null); // 'installment' | 'wallet' | null
  const [error, setError] = useState('');

  const choose = async (option) => {
    if (option === chosen) return;
    setSaving(true);
    setError('');
    try {
      const { data } = await api.patch(`/profile/my-extra-hours/${request._id}/choice`, { option });
      setChosen(data.request.settlementOption);
      toast('Choice saved');
    } catch (err) {
      setError(errorMessage(err));
    } finally {
      setSaving(false);
    }
  };

  const payByCard = async () => {
    setSaving(true);
    setError('');
    try {
      await startCardPayment(request._id); // leaves the page on success
    } catch (err) {
      setError(errorMessage(err));
      setSaving(false);
    }
  };

  const confirm = async () => {
    const action = CONFIRMATIONS[confirming];
    setSaving(true);
    setError('');
    try {
      await api.post(action.url(request._id));
      toast(action.done);
      setConfirming(null);
      onSettled();
    } catch (err) {
      setError(errorMessage(err));
      setConfirming(null);
    } finally {
      setSaving(false);
    }
  };

  const short = walletBalance != null && walletBalance < request.amount;
  const shown = TILES.some((t) => t.value === chosen) ? chosen : 'none';
  // one step-2 layer: visible when it is the chosen one, otherwise hidden (keeps its space) and inert (not focusable)
  const layer = (key) => ({
    className: `m03-eh-act__layer${shown === key ? '' : ' is-hidden'}`,
    inert: shown !== key,
    'aria-hidden': shown === key ? undefined : true,
  });

  return (
    <article className="m03-x-topay" aria-labelledby={`${name}-title`} {...assistTarget('eh.request', request.reference)}>
      <div className="m03-x-topay__head">
        <h3 id={`${name}-title`} className="m03-x-topay__title">
          {request.reference ?? 'Extra hours request'}
        </h3>
        <span className="m03-x-status is-warning">{AWAITING_CHOICE}</span>
      </div>

      <CourseLines request={request} />

      <fieldset className="m03-x-choice" disabled={saving}>
        <legend className="m03-x-step">
          <span className="m03-x-step__num">1</span> How do you want to pay {money(request.amount)}?
        </legend>
        <div className="m03-x-tiles">
          {TILES.map((t) => (
            <label key={t.value} className={`m03-x-tile${chosen === t.value ? ' is-on' : ''}`}>
              <input type="radio" name={name} value={t.value} checked={chosen === t.value} onChange={() => choose(t.value)} />
              <span className="m03-x-tile__icon" aria-hidden="true">
                <Icon name={t.icon} size={20} />
              </span>
              <span className="m03-x-tile__text">
                <span className="m03-x-tile__title">{t.title}</span>
                <span className="m03-x-tile__sub">{t.text}</span>
              </span>
              <span className="m03-x-tile__radio" aria-hidden="true" />
            </label>
          ))}
        </div>
      </fieldset>

      {/* Step 2 is always there. Its three layers share one grid cell (my-extra-hours.css), so the area keeps the
          height of the tallest one; only the active layer is visible, the others are hidden and inert. */}
      <div className="m03-eh-act">
        <div {...layer('none')}>
          <p className="m03-x-step">
            <span className="m03-x-step__num">2</span> Confirm your choice
          </p>
          <div className="m03-x-act__buttons">
            <Button variant="primary" icon="check" className="m03-x-bigbtn" disabled>
              Confirm
            </Button>
          </div>
          <p className="m03-eh-act__hint">Choose how to pay</p>
        </div>

        <div {...layer('pay_now')}>
          <p className="m03-x-step">
            <span className="m03-x-step__num">2</span> Pay it
          </p>
          {request.lastFailedAttempt && <FailedAttempt attempt={request.lastFailedAttempt} requestId={request._id} />}
          <div className="m03-x-act__buttons">
            <Button variant="primary" icon="wallet" className="m03-x-bigbtn" disabled={saving || short} onClick={() => setConfirming('wallet')}>
              Pay from wallet{walletBalance != null ? ` (balance ${money(walletBalance)})` : ''}
            </Button>
            <Button icon="send" className="m03-x-bigbtn" loading={saving && !confirming && chosen === 'pay_now'} disabled={saving} onClick={payByCard}>
              Pay with PayPal
            </Button>
          </div>
          {short && (
            <p className="m03-x-act__why">
              Your wallet is {money(request.amount - walletBalance)} short, so pay with PayPal or add it to your next installment.
            </p>
          )}
          <p className="m03-x-muted">PayPal opens in its sandbox (test mode, no real money) and charges in USD at a demo rate.</p>
        </div>

        <div {...layer('next_installment')}>
          <p className="m03-x-step">
            <span className="m03-x-step__num">2</span> Confirm it
          </p>
          <div className="m03-x-act__buttons">
            <Button variant="primary" icon="check" className="m03-x-bigbtn" disabled={saving} onClick={() => setConfirming('installment')}>
              Confirm: add {money(request.amount)} to my next installment
            </Button>
          </div>
        </div>
      </div>

      {error && <Alert tone="danger">{error}</Alert>}

      <p className="m03-x-muted">This stays {AWAITING_CHOICE} until you confirm an option.</p>

      <ConfirmDialog
        open={Boolean(confirming)}
        onClose={() => setConfirming(null)}
        onConfirm={confirm}
        title={confirming ? CONFIRMATIONS[confirming].title(request.amount) : ''}
        confirmLabel="Confirm"
        tone="info"
        loading={saving}
      >
        {confirming && CONFIRMATIONS[confirming].body}
      </ConfirmDialog>
    </article>
  );
}

/* ------------------------------------------------------------------ Past requests */

/**
 * Reqs 88, 94, 95, 97: one past request in a pop-up that never scrolls. Header (one line): number + full status, and
 * "EGP x · n credit hours" on the right; then two columns: Courses (if approved) and Payment on the left, the status
 * History on the right. Closed with the Modal's ×, Escape or a backdrop click. A Receipt / Deferred confirmation
 * link swaps this pop-up for the document pop-up (the page hides this one meanwhile); only one is ever on screen.
 */
function RequestModal({ request, payments, onClose, onOpenDocument }) {
  const status = statusOf(request);
  const approved = request.status !== 'rejected';
  const reasons = useRecordReasons(request._id);
  const newestFirst = [...payments].sort((a, b) => new Date(b.createdAt) - new Date(a.createdAt));
  // a rejected request has no courses and no payments: its pop-up is just the facts and the history, one column
  const single = !approved && payments.length === 0;

  return (
    <Modal
      open
      onClose={onClose}
      title={
        <span className="m03-ehm__title">
          <span className="m03-ehm__ref">{request.reference ?? 'Extra hours request'}</span>
          <StatusBadge status={status} />
        </span>
      }
      width={single ? 560 : 940}
      className="m03-ehm"
    >
      <dl className="m03-ehm__facts">
        <div>
          <dt>Total</dt>
          <dd>{money(request.amount)}</dd>
        </div>
        <div>
          <dt>Credit hours</dt>
          <dd>{hoursOf(request)}</dd>
        </div>
        <div>
          <dt>Requested</dt>
          <dd>{longDate(request.createdAt) ?? '—'}</dd>
        </div>
        {request.settlementOption && (
          <div>
            <dt>Settlement</dt>
            <dd>{SETTLEMENT_OPTION_LABELS[request.settlementOption] ?? request.settlementOption}</dd>
          </div>
        )}
      </dl>

      <div className={`m03-ehm__cols${single ? ' is-single' : ''}`}>
        {!single && (
          <div className="m03-ehm__col">
            {approved && (
              <section className="m03-ehm__sec" aria-label="Courses">
                <h3 className="m03-ehm__label">Courses</h3>
                <CourseLines request={request} showTotal={false} />
              </section>
            )}

            {payments.length > 0 && (
              <section className="m03-ehm__sec" aria-label="Payment">
                <h3 className="m03-ehm__label">Payment</h3>
                <ul className="m03-x-records" aria-label="Payments and deferred charges">
                  {newestFirst.map((p) => {
                    const doc = documentLabel(p);
                    const label = FINANCIAL_STATUS_LABELS[p.status] ?? p.status;
                    return (
                      <li key={p._id} className="m03-x-record">
                        <div className="m03-x-record__main">
                          <p className="m03-x-record__top">
                            <span className="m03-x-record__ref ot-mono">{p.reference}</span>
                            <span className={`m03-x-status is-${toneForStatus(label)}`}>{label}</span>
                          </p>
                          <p className="m03-x-record__meta">{recordLine(p, reasons[p.reference])}</p>
                        </div>
                        {doc && (
                          <Button variant="secondary" size="sm" icon="file" onClick={() => onOpenDocument(p._id)}>
                            {doc}
                          </Button>
                        )}
                      </li>
                    );
                  })}
                </ul>
              </section>
            )}
          </div>
        )}

        <section className={`m03-ehm__col m03-ehm__sec${single ? '' : ' m03-ehm__col--side'}`} aria-label="History">
          <h3 className="m03-ehm__label">History</h3>
          <ExtraHoursStatusPath requestId={request._id} />
        </section>
      </div>
    </Modal>
  );
}

/* ------------------------------------------------------------------ page */

/** Reqs 88, 90-95, 97: the advising student's decided extra hours requests, what to pay and what happened. */
export default function MyExtraHoursPage() {
  const [requests, setRequests] = useState([]);
  const [payments, setPayments] = useState([]);
  const [walletBalance, setWalletBalance] = useState(null);
  const [loading, setLoading] = useState(true);
  const [error, setError] = useState('');
  const [reloadKey, setReloadKey] = useState(0);
  const [documentFor, setDocumentFor] = useState(null); // req 94: the record whose receipt / confirmation is open
  const [searchParams, setSearchParams] = useSearchParams();
  const [paypalResult, setPaypalResult] = useState(null); // { tone, title, text } after coming back from PayPal
  const paypalHandled = useRef(false);
  const [retryRecordId, setRetryRecordId] = useState(null); // the PayPal attempt that just failed / was cancelled
  const [pastPage, setPastPage] = useState(1);
  // rows per page = the whole rows that fit in the space left on the screen (like every other table)
  const fit = useFitRows({ rowHeight: 56, watch: loading, page: pastPage, onPage: setPastPage });

  // Reqs 91, 93: back from PayPal (?record=…&paypal=return|cancel): finish the attempt once, then show the result.
  useEffect(() => {
    const recordId = searchParams.get('record');
    const paypal = searchParams.get('paypal');
    if (!recordId || !paypal || paypalHandled.current) return;
    paypalHandled.current = true;

    api
      .post(`/profile/my-payments/${recordId}/complete-gateway`, { cancelled: paypal === 'cancel' })
      .then(({ data }) => {
        const { status, reference } = data.payment;
        // A failed or cancelled attempt is shown once, on its request, next to "Retry" (req 93): that request's
        // block starts on Pay now (only on this return; a reload or a tab switch starts with nothing selected).
        if (status !== 'paid') setRetryRecordId(recordId);
        if (status === 'paid') setPaypalResult({ tone: 'success', title: `Payment received (${reference})`, text: 'Your extra hours are now active. The receipt is under Past requests.' });
      })
      .catch((err) => setPaypalResult({ tone: 'danger', title: 'Could not finish the PayPal payment', text: errorMessage(err) }))
      .finally(() => {
        setSearchParams({}, { replace: true });
        setReloadKey((k) => k + 1);
      });
  }, [searchParams, setSearchParams]);

  useEffect(() => {
    let alive = true;
    setLoading(true);
    Promise.all([
      api.get(`/profile/my-extra-hours?page=1&limit=${LIMIT}`),
      api.get(`/profile/my-payments?page=1&limit=${LIMIT}`).catch(() => ({ data: { items: [] } })),
      api.get('/profile/wallet?page=1&limit=1').catch(() => null), // read-only balance on "Pay from wallet"
    ])
      .then(([req, pay, wallet]) => {
        if (!alive) return;
        setRequests(req.data.items ?? []);
        setPayments(pay.data.items ?? []);
        setWalletBalance(wallet ? wallet.data.balance : null);
        setError('');
      })
      .catch((err) => alive && setError(errorMessage(err)))
      .finally(() => alive && setLoading(false));
    return () => {
      alive = false;
    };
  }, [reloadKey]);

  const awaiting = requests.filter(isAwaiting);
  const past = requests.filter((r) => !isAwaiting(r));
  // ?tab= (default: To pay while anything awaits a choice) and ?request= (the past request opened in place)
  const tab = TABS.some((t) => t.value === searchParams.get('tab')) ? searchParams.get('tab') : awaiting.length ? 'topay' : 'past';
  const openId = searchParams.get('request');
  const setParam = (key, value) =>
    setSearchParams(
      (prev) => {
        const next = new URLSearchParams(prev);
        if (value) next.set(key, value);
        else next.delete(key);
        return next;
      },
      { replace: true }
    );
  const counts = { topay: awaiting.length, past: past.length };
  const paymentsOf = (r) => payments.filter((p) => String(p.request?._id ?? p.request) === String(r._id));
  const ready = !loading && !error;
  const openRequest = ready ? past.find((r) => String(r._id) === openId) : null; // ?request= opens past requests only

  return (
    <>
      <PageHeader title="Extra Hours" />
      {paypalResult && (
        <Alert tone={paypalResult.tone} title={paypalResult.title}>
          {paypalResult.text}
        </Alert>
      )}
      {error && <Alert tone="danger">{error}</Alert>}

      {/* loading / no requests: the same card, with the spinner or the empty state in it */}
      {!error && (loading || requests.length === 0) && (
        <div className="m03-x m03-eh m03-eh--state">
          {loading ? (
            <Spinner label="Loading your requests…" />
          ) : (
            <EmptyState icon="file" title="No decided extra hours requests" description="Requests appear here once the Coordinator approves or rejects them." />
          )}
        </div>
      )}

      {/* ONE card, down to the bottom of the page, with the tabs inside it (as on My wallet) */}
      {ready && requests.length > 0 && (
        <div className="m03-x m03-eh m03-eh--tabs">
          <Tabs
            label="My extra hours"
            tabs={TABS.map((x) => ({ id: x.value, label: x.label, count: counts[x.value] }))}
            value={tab}
            onChange={(v) => setParam('tab', v)}
          />

          {tab === 'topay' && (
            <section id="m03-panel-topay" role="tabpanel" aria-label="To pay" className="m03-eh__panel">
              {awaiting.length ? (
                <div className="m03-x-sec">
                  {awaiting.map((r) => (
                    <ToPayBlock
                      key={`${r._id}-${reloadKey}`}
                      request={r}
                      walletBalance={walletBalance}
                      startOn={retryRecordId && String(r.lastFailedAttempt?._id) === retryRecordId ? 'pay_now' : null}
                      onSettled={() => setReloadKey((k) => k + 1)}
                    />
                  ))}
                </div>
              ) : (
                <EmptyState icon="checkCircle" title="Nothing to pay right now" description="A request waits here for your payment choice once the Coordinator approves it." />
              )}
            </section>
          )}

          {tab === 'past' && (
            <>
              <div className="ot-fit" ref={fit.ref} id="m03-panel-past" role="tabpanel" aria-label="Past requests">
                <DataTable
                  caption="Past extra hours requests"
                  rows={past.slice((Math.min(pastPage, Math.max(1, Math.ceil(past.length / fit.size))) - 1) * fit.size, Math.min(pastPage, Math.max(1, Math.ceil(past.length / fit.size))) * fit.size)}
                  rowKey="_id"
                  onRowClick={(r) => setParam('request', r._id)}
                  columns={[
                    { key: 'reference', header: 'Request', width: 130, render: (r) => <span className="ot-mono" {...assistTarget('eh.request', r.reference)}>{r.reference ?? 'Request'}</span> },
                    {
                      key: 'courses',
                      header: 'Courses',
                      render: (r) => (r.courses ?? []).map((c) => c.course?.code).filter(Boolean).join(', ') || '—',
                    },
                    { key: 'hours', header: 'Hours', align: 'right', width: 90, render: (r) => hoursOf(r) },
                    { key: 'amount', header: 'Amount', align: 'right', width: 130, render: (r) => <b>{money(r.amount)}</b> },
                    { key: 'status', header: 'Status', width: 210, render: (r) => <StatusBadge status={statusOf(r)} /> },
                    { key: 'date', header: 'Requested', width: 140, render: (r) => longDate(r.createdAt) ?? '—' },
                  ]}
                  empty={<EmptyState icon="file" title="No past requests yet" />}
                />
              </div>
              <div className="ot-fit-foot">
                <Pagination
                  inline
                  page={Math.min(pastPage, Math.max(1, Math.ceil(past.length / fit.size)))}
                  total={past.length}
                  pageSize={fit.size}
                  onChange={setPastPage}
                  label="Past requests pages"
                />
              </div>
            </>
          )}
        </div>
      )}

      {/* One pop-up at a time: a document link hides the request pop-up and opens the document (req 94). Closing the
          document (Close, Escape, backdrop) closes both and leaves the student on Past requests, where the request
          is; it does not step back to the request pop-up. ?request= stays in the URL while the document is open. */}
      {openRequest && !documentFor && (
        <RequestModal request={openRequest} payments={paymentsOf(openRequest)} onClose={() => setParam('request', null)} onOpenDocument={setDocumentFor} />
      )}
      <PaymentDocumentModal
        recordId={documentFor}
        open={Boolean(documentFor)}
        onClose={() => {
          setDocumentFor(null);
          setParam('request', null);
        }}
      />
    </>
  );
}
