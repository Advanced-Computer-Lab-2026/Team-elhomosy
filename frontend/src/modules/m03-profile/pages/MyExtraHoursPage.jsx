import { useEffect, useRef, useState } from 'react';
import { useSearchParams } from 'react-router-dom';
import api, { errorMessage } from '../../../api/client';
import {
  PageHeader, Card, CardHeader, DataTable, KeyValue, Tag, StatusBadge, Button, Note, ConfirmDialog, Pagination, EmptyState, Spinner, Alert, useToast,
} from '../../../components/ui';
import PaymentHistoryCard from '../components/PaymentHistoryCard';
import ExtraHoursHistoryDrawer from '../components/ExtraHoursHistoryDrawer';
import { PAYMENT_METHOD_LABELS } from '../labels';

const PAGE_SIZE = 20;
const KIND_LABELS = { repeated: 'Repeated course', new: 'New course' };
const AWAITING_CHOICE = 'Awaiting Payment Choice';
const SETTLEMENT_CHOICES = [
  { value: 'pay_now', label: 'Pay now', icon: 'wallet' },
  { value: 'next_installment', label: 'Add to next installment', icon: 'calendar' },
];

const money = (n) => `EGP ${Number(n ?? 0).toLocaleString('en-US')}`;
const date = (d) => new Date(d).toLocaleDateString('en-GB', { day: 'numeric', month: 'short', year: 'numeric' });

const COLUMNS = [
  { key: 'course', header: 'Course', render: (c) => (c.course ? `${c.course.code} ${c.course.name}` : '—') },
  { key: 'kind', header: 'Type', render: (c) => <Tag>{KIND_LABELS[c.kind]}</Tag> },
  { key: 'creditHours', header: 'Credit hours', align: 'right' },
  { key: 'pricePerHour', header: 'Price per hour', align: 'right', render: (c) => money(c.pricePerHour) },
  { key: 'subtotal', header: 'Subtotal', align: 'right', render: (c) => money(c.subtotal) },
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

function SettlementChoice({ request, onSettled }) {
  const toast = useToast();
  const [chosen, setChosen] = useState(request.settlementOption);
  const [saving, setSaving] = useState(false);
  const [confirming, setConfirming] = useState(null); // 'installment' | 'wallet' | null
  const [error, setError] = useState('');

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
      const { data } = await api.post(action.url(request._id));
      toast(action.done);
      onSettled(data);
    } catch (err) {
      setError(errorMessage(err));
      setConfirming(null);
      setSaving(false);
    }
  };

  const choose = async (option) => {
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

  return (
    <div className="ot-col">
      {error && <Alert tone="danger">{error}</Alert>}
      <div className="ot-row">
        {SETTLEMENT_CHOICES.map((c) => (
          <Button key={c.value} size="sm" icon={chosen === c.value ? 'check' : c.icon} disabled={saving} onClick={() => choose(c.value)}>
            {c.label}
          </Button>
        ))}
        {chosen === 'next_installment' && (
          <Button size="sm" variant="primary" disabled={saving} onClick={() => setConfirming('installment')}>
            Confirm next installment
          </Button>
        )}
        {chosen === 'pay_now' && (
          <>
            <Button size="sm" variant="primary" icon="wallet" disabled={saving} onClick={() => setConfirming('wallet')}>
              Pay by wallet
            </Button>
            <Button size="sm" icon="send" loading={saving && !confirming} disabled={saving} onClick={payByCard}>
              Pay by card (PayPal)
            </Button>
          </>
        )}
      </div>
      {chosen === 'pay_now' && (
        <Note>Card payments open the PayPal sandbox (test mode, no real money). It charges in USD at a demo rate.</Note>
      )}
      <Note>You can change your choice. This request stays {AWAITING_CHOICE} until you confirm an option.</Note>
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
    </div>
  );
}

/** Req 91: the successful payment of a paid request. */
function Payment({ payment }) {
  return (
    <div className="ot-grid ot-grid--4">
      <KeyValue label="Payment reference" value={payment.reference} />
      <KeyValue label="Paid by" value={PAYMENT_METHOD_LABELS[payment.method]} />
      <KeyValue label="Amount paid" value={money(payment.amount)} />
      <KeyValue label="Paid on" value={date(payment.paidAt)} />
    </div>
  );
}

/** Req 93: the last card attempt failed or was cancelled; the student can retry it. */
function FailedAttempt({ attempt, requestId }) {
  const [retrying, setRetrying] = useState(false);
  const [error, setError] = useState('');
  const what = attempt.status === 'failed' ? 'failed' : 'was cancelled';
  const reason = attempt.status === 'failed' ? attempt.reason : 'Nothing was charged. Retry, or choose another option below.';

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
    <div className="ot-col">
      <Alert tone="warning" title={`Your last card payment (${attempt.reference}) ${what}.`}>
        {reason}
      </Alert>
      {error && <Alert tone="danger">{error}</Alert>}
      <div className="ot-row">
        <Button size="sm" variant="primary" icon="send" loading={retrying} onClick={retry}>
          Retry card payment
        </Button>
      </div>
    </div>
  );
}

/** Req 92: the outstanding deferred charge. It is not a payment, so it is never labelled as paid. */
function DeferredCharge({ charge }) {
  return (
    <div className="ot-grid ot-grid--4">
      <KeyValue label="Deferred-charge reference" value={charge.reference} />
      <KeyValue label="Installment" value={charge.installment?.label} />
      <KeyValue label="Amount due" value={money(charge.amount)} />
      <KeyValue label="Confirmed on" value={date(charge.confirmedAt)} />
    </div>
  );
}

const DECISION_LABELS = { approved: 'Approved', paid: 'Paid', rejected: 'Rejected' };

/** One request: its itemized courses, total credit hours, total cost, settlement and history. */
function ExtraHoursRequestCard({ request }) {
  const courses = request.courses ?? []; // older requests have no itemized courses
  const totalHours = courses.reduce((sum, c) => sum + c.creditHours, 0);
  const [settlementStatus, setSettlementStatus] = useState(request.settlementStatus);
  const [deferredCharge, setDeferredCharge] = useState(request.deferredCharge);
  const [payment, setPayment] = useState(request.payment);
  const [historyOpen, setHistoryOpen] = useState(false);
  const status = settlementStatus ?? DECISION_LABELS[request.status];

  const onSettled = (data) => {
    setSettlementStatus(data.request.settlementStatus);
    if (data.deferredCharge) setDeferredCharge(data.deferredCharge);
    if (data.payment) setPayment(data.payment);
  };

  return (
    <Card>
      <CardHeader
        title={`Extra-hours request ${request.reference ?? ''}`}
        icon="file"
        action={
          <div className="ot-row">
            {status && <StatusBadge status={status} />}
            <Button size="sm" variant="ghost" icon="clock" onClick={() => setHistoryOpen(true)}>
              History
            </Button>
          </div>
        }
      />
      <ExtraHoursHistoryDrawer requestId={request._id} open={historyOpen} onClose={() => setHistoryOpen(false)} />
      <div className="ot-col">
        <DataTable columns={COLUMNS} rows={courses} rowKey={(c) => `${c.course?._id}-${c.kind}`} />
        <div className="ot-grid ot-grid--2">
          <KeyValue label="Total credit hours" value={totalHours} />
          <KeyValue label="Total cost" value={money(request.amount)} />
        </div>
        {settlementStatus === AWAITING_CHOICE && request.lastFailedAttempt && (
          <FailedAttempt attempt={request.lastFailedAttempt} requestId={request._id} />
        )}
        {settlementStatus === AWAITING_CHOICE && <SettlementChoice request={request} onSettled={onSettled} />}
        {deferredCharge && <DeferredCharge charge={deferredCharge} />}
        {payment && <Payment payment={payment} />}
      </div>
    </Card>
  );
}

/** Reqs 88, 90, 91, 92, 95: the advising student's decided extra-hours requests, itemized, their settlement and history. */
export default function MyExtraHoursPage() {
  const [data, setData] = useState({ items: [], total: 0 });
  const [page, setPage] = useState(1);
  const [loading, setLoading] = useState(true);
  const [error, setError] = useState('');
  const [reloadKey, setReloadKey] = useState(0);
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
        // A failed or cancelled attempt is shown once, inside its request card, next to "Retry card payment" (req 93).
        if (status === 'paid') setPaypalResult({ tone: 'success', title: `Payment received (${reference})`, text: 'Your extra hours are now active. The receipt is in the history below.' });
      })
      .catch((err) => setPaypalResult({ tone: 'danger', title: 'Could not finish the card payment', text: errorMessage(err) }))
      .finally(() => {
        setSearchParams({}, { replace: true });
        setReloadKey((k) => k + 1);
      });
  }, [searchParams, setSearchParams]);

  useEffect(() => {
    setLoading(true);
    api
      .get(`/profile/my-extra-hours?page=${page}&limit=${PAGE_SIZE}`)
      .then(({ data }) => {
        setData(data);
        setError('');
      })
      .catch((err) => setError(errorMessage(err)))
      .finally(() => setLoading(false));
  }, [page, reloadKey]);

  return (
    <>
      <PageHeader title="My extra hours" subtitle="Extra-hours requests the Coordinator has decided on." />
      {paypalResult && (
        <Alert tone={paypalResult.tone} title={paypalResult.title}>
          {paypalResult.text}
        </Alert>
      )}
      {error && <Alert tone="danger">{error}</Alert>}
      {loading && <Spinner label="Loading your requests…" />}
      {!loading && !error && data.items.length === 0 && (
        <Card>
          <EmptyState icon="file" title="No decided extra-hours requests" description="Requests appear here once the Coordinator approves or rejects them." />
        </Card>
      )}
      {!loading && !error && data.items.length > 0 && (
        <div className="ot-col">
          {data.items.map((request) => (
            <ExtraHoursRequestCard key={request._id} request={request} />
          ))}
          {data.total > PAGE_SIZE && <Pagination page={page} total={data.total} pageSize={PAGE_SIZE} onChange={setPage} />}
        </div>
      )}
      <PaymentHistoryCard key={reloadKey} />
    </>
  );
}
