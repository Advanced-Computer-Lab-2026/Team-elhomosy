import { useEffect, useId, useRef, useState } from 'react';
import { useSearchParams } from 'react-router-dom';
import api, { errorMessage } from '../../../api/client';
import { PageHeader, Button, ConfirmDialog, EmptyState, Spinner, Alert, Icon, useToast } from '../../../components/ui';
import { toneForStatus } from '../../../config/statusTones';
import ExtraHoursStatusPath from '../components/ExtraHoursStatusPath';
import PaymentDocumentModal from '../components/PaymentDocumentModal';
import { PAYMENT_METHOD_LABELS, SETTLEMENT_OPTION_LABELS, FINANCIAL_STATUS_LABELS } from '../labels';
import '../house.css';
import '../my-extra-hours.css';

/**
 * The advising student's extra-hours requests, showing only what reqs 88, 90-95 and 97 need (the wallet history,
 * req 89, stays on the Wallet page):
 *  Header   one fact: "Awaiting your choice · EGP x · N requests", or "Nothing to pay".
 *  Two text tabs (?tab=topay|past; default To pay while anything awaits a choice, else Past requests):
 *  To pay   one block per request Awaiting Payment Choice: its courses and total (req 88), step 1 = two tiles
 *           (radio inputs) Pay now / Add to my next installment, saved with PATCH /choice (req 90; it stays awaiting
 *           until confirmed), step 2 = pay from the wallet or with PayPal (req 91; PayPal returns here with
 *           ?record=&paypal=, a failed / cancelled attempt can be retried, req 93) or confirm the next installment
 *           (req 92).
 *  Past requests  one line each on a fixed grid (number · hours · total · short status · chevron); one opens in place
 *           (?request=): its full status, its status path from the
 *           history (req 95), its courses if it was approved (req 88), and its payment / deferred-charge records
 *           (req 97) with the receipt or deferred confirmation (req 94, the existing PaymentDocumentModal).
 * All requests and payments are loaded at once (limit 100): a student has only a few.
 */

const LIMIT = 100;
const KIND_LABELS = { repeated: 'Repeated', new: 'New course' };
const AWAITING_CHOICE = 'Awaiting Payment Choice';
const DECISION_LABELS = { approved: 'Approved', paid: 'Paid', rejected: 'Rejected' };

const money = (n) => `EGP ${Number(n ?? 0).toLocaleString('en-US')}`;
const hoursOf = (r) => (r.courses ?? []).reduce((sum, c) => sum + c.creditHours, 0);
const statusOf = (r) => r.settlementStatus ?? DECISION_LABELS[r.status] ?? r.status;
const plural = (n, word) => `${n} ${word}${n === 1 ? '' : 's'}`;
const isAwaiting = (r) => r.settlementStatus === AWAITING_CHOICE;
// Short labels for the request rows (same colours as the full ones, which stay in the opened details)
const SHORT_STATUS = {
  [AWAITING_CHOICE]: 'Awaiting choice',
  'Deferred to Next Installment': 'Deferred',
  Paid: 'Paid',
  Failed: 'Failed',
  Cancelled: 'Cancelled',
  Refunded: 'Refunded',
  Rejected: 'Rejected',
  Approved: 'Approved',
};
const TABS = [
  { value: 'topay', label: 'To pay' },
  { value: 'past', label: 'Past requests' },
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
    title: (amount) => `Add ${money(amount)} to your next installment?`,
    body: 'The approved hours become active immediately. Your wallet is not charged and no payment is taken now.',
    done: 'Added to your next installment',
  },
  wallet: {
    url: (id) => `/profile/my-extra-hours/${id}/pay-wallet`,
    title: (amount) => `Pay ${money(amount)} from your wallet?`,
    body: 'The whole amount is taken from your wallet balance. The approved hours become active once the payment succeeds.',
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
const settlementText = (r) =>
  r.settlementOption === 'pay_now'
    ? `${SETTLEMENT_OPTION_LABELS.pay_now} · ${PAYMENT_METHOD_LABELS[r.method] ?? '—'}`
    : `${SETTLEMENT_OPTION_LABELS.next_installment} · ${r.installment?.label ?? '—'}`;

/* ------------------------------------------------------------------ shared pieces */

/** Req 88: the courses as hairline rows, then the total. */
function CourseLines({ request }) {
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
      <div className="m03-x-total">
        <span>
          Total <b>{plural(hoursOf(request), 'credit hour')}</b>
        </span>
        <strong>{money(request.amount)}</strong>
      </div>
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
function ToPayBlock({ request, walletBalance, onSettled }) {
  const toast = useToast();
  const name = useId();
  const [chosen, setChosen] = useState(request.settlementOption);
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

  return (
    <article className="m03-x-topay" aria-labelledby={`${name}-title`}>
      <div className="m03-x-topay__head">
        <h3 id={`${name}-title`} className="m03-x-topay__title">
          {request.reference ?? 'Extra-hours request'}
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

      {error && <Alert tone="danger">{error}</Alert>}

      {chosen && (
        <div className="m03-x-act">
          <p className="m03-x-step">
            <span className="m03-x-step__num">2</span> {chosen === 'pay_now' ? 'Pay it' : 'Confirm it'}
          </p>
          {chosen === 'pay_now' ? (
            <>
              {request.lastFailedAttempt && <FailedAttempt attempt={request.lastFailedAttempt} requestId={request._id} />}
              <div className="m03-x-act__buttons">
                <Button variant="primary" icon="wallet" className="m03-x-bigbtn" disabled={saving || short} onClick={() => setConfirming('wallet')}>
                  Pay from wallet{walletBalance != null ? ` (balance ${money(walletBalance)})` : ''}
                </Button>
                <Button icon="send" className="m03-x-bigbtn" loading={saving && !confirming} disabled={saving} onClick={payByCard}>
                  Pay with PayPal
                </Button>
              </div>
              {short && (
                <p className="m03-x-act__why">
                  Your wallet is {money(request.amount - walletBalance)} short, so pay with PayPal or add it to your next installment.
                </p>
              )}
              <p className="m03-x-muted">PayPal opens in its sandbox (test mode, no real money) and charges in USD at a demo rate.</p>
            </>
          ) : (
            <div className="m03-x-act__buttons">
              <Button variant="primary" icon="check" className="m03-x-bigbtn" disabled={saving} onClick={() => setConfirming('installment')}>
                Confirm: add {money(request.amount)} to my next installment
              </Button>
            </div>
          )}
        </div>
      )}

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

/** One past request: a compact line that opens in place (reqs 88, 94, 95, 97). */
function PastRequest({ request, payments, open, onToggle, onOpenDocument }) {
  const panelId = useId();
  const status = statusOf(request);
  const approved = request.status !== 'rejected';

  return (
    <li className={`m03-x-past${open ? ' is-open' : ''}`}>
      <button type="button" className="m03-x-past__row" aria-expanded={open} aria-controls={panelId} onClick={onToggle}>
        <span className="m03-x-past__ref">{request.reference ?? 'Request'}</span>
        <span className="m03-x-past__hours">{plural(hoursOf(request), 'hour')}</span>
        <span className="m03-x-past__amount">{money(request.amount)}</span>
        <span className={`m03-x-past__status m03-x-status is-${toneForStatus(status)}`} title={status}>
          {SHORT_STATUS[status] ?? status}
        </span>
        <Icon name="chevDown" size={16} className={`m03-x-past__chev${open ? ' is-open' : ''}`} />
      </button>
      {open && (
        <div id={panelId} className="m03-x-past__body">
          <p className="m03-x-past__full">
            Status <span className={`m03-x-status is-${toneForStatus(status)}`}>{status}</span>
          </p>
          <ExtraHoursStatusPath requestId={request._id} />
          {approved && <CourseLines request={request} />}
          {payments.length > 0 && (
            <ul className="m03-x-records" aria-label="Payments and deferred charges">
              {payments.map((p) => {
                const doc = documentLabel(p);
                const label = FINANCIAL_STATUS_LABELS[p.status] ?? p.status;
                return (
                  <li key={p._id} className="m03-x-record">
                    <span className="m03-x-record__ref ot-mono">{p.reference}</span>
                    <span className="m03-x-record__how">{settlementText(p)}</span>
                    <span className={`m03-x-status is-${toneForStatus(label)}`}>{label}</span>
                    <span className="m03-x-record__doc">
                      {doc && (
                        <button type="button" className="m03-x-link" onClick={() => onOpenDocument(p._id)}>
                          {doc}
                        </button>
                      )}
                    </span>
                  </li>
                );
              })}
            </ul>
          )}
        </div>
      )}
    </li>
  );
}

/* ------------------------------------------------------------------ page */

/** The header fact: what is owed right now. */
function OwedFact({ awaiting }) {
  if (!awaiting.length) {
    return (
      <div className="m03-x-fact">
        <strong className="is-quiet">Nothing to pay</strong>
      </div>
    );
  }
  return (
    <div className="m03-x-fact is-due">
      <span>Awaiting your choice</span>
      <strong>{money(awaiting.reduce((s, r) => s + r.amount, 0))}</strong>
      <em>{plural(awaiting.length, 'request')}</em>
    </div>
  );
}

/** Reqs 88, 90-95, 97: the advising student's decided extra-hours requests, what to pay and what happened. */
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
        // A failed or cancelled attempt is shown once, on its request, next to "Retry" (req 93).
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

  return (
    <>
      {/* With requests, the title and the amount sit in the card's top row; the shared header keeps only the bell
          (its h1 stays for screen readers, visually hidden by .m03-eh-pagehead). */}
      <PageHeader title="My extra hours" className={ready && requests.length > 0 ? 'm03-eh-pagehead' : undefined} />
      {paypalResult && (
        <Alert tone={paypalResult.tone} title={paypalResult.title}>
          {paypalResult.text}
        </Alert>
      )}
      {error && <Alert tone="danger">{error}</Alert>}
      {loading && <Spinner label="Loading your requests…" />}
      {ready && requests.length === 0 && (
        <div className="m03-x m03-eh m03-x--empty">
          <EmptyState icon="file" title="No decided extra-hours requests" description="Requests appear here once the Coordinator approves or rejects them." />
        </div>
      )}

      {ready && requests.length > 0 && (
        <div className="m03-x m03-eh">
          <div className="m03-eh-head">
            <span className="m03-eh-head__title" aria-hidden="true">
              My extra hours
            </span>
            <OwedFact awaiting={awaiting} />
          </div>
          <div className="m03-x-tabs" role="tablist" aria-label="My extra hours">
            {TABS.map((t) => (
              <button
                key={t.value}
                type="button"
                role="tab"
                id={`m03-tab-${t.value}`}
                aria-selected={tab === t.value}
                aria-controls={`m03-panel-${t.value}`}
                className="m03-x-tabs__tab"
                onClick={() => setParam('tab', t.value)}
              >
                {t.label} <span className="m03-x-tabs__count">({counts[t.value]})</span>
              </button>
            ))}
          </div>

          {tab === 'topay' && (
            <section id="m03-panel-topay" role="tabpanel" aria-labelledby="m03-tab-topay" className={awaiting.length ? 'm03-x-sec' : undefined}>
              {awaiting.length ? (
                awaiting.map((r) => (
                  <ToPayBlock key={`${r._id}-${reloadKey}`} request={r} walletBalance={walletBalance} onSettled={() => setReloadKey((k) => k + 1)} />
                ))
              ) : (
                <p className="m03-x-muted">Nothing to pay right now.</p>
              )}
            </section>
          )}

          {tab === 'past' && (
            <section id="m03-panel-past" role="tabpanel" aria-labelledby="m03-tab-past" className="m03-x-pastsec">
              {past.length ? (
                <ul className="m03-x-pastlist">
                  {past.map((r) => (
                    <PastRequest
                      key={r._id}
                      request={r}
                      payments={paymentsOf(r)}
                      open={openId === r._id}
                      onToggle={() => setParam('request', openId === r._id ? null : r._id)}
                      onOpenDocument={setDocumentFor}
                    />
                  ))}
                </ul>
              ) : (
                <p className="m03-x-muted">No past requests yet.</p>
              )}
            </section>
          )}
        </div>
      )}

      <PaymentDocumentModal recordId={documentFor} open={Boolean(documentFor)} onClose={() => setDocumentFor(null)} />
    </>
  );
}
