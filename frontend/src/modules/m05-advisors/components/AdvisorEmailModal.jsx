import { useEffect, useRef, useState } from 'react';
import { Modal, Button, TextField, Alert, Spinner, useToast } from '../../../components/ui';
import '../assign-advisor.css';
import { useDebounce } from '../../../hooks';
import { errorMessage } from '../../../api/client';
import { addAdvisor, fetchAdvisors, lookupAdvisor, removeAdvisor } from '../api';
import { STAFF_DOMAIN } from '../utils';

/**
 * Add (req 11) or remove (req 12) an advisor by typing their GUC email.
 * While typing, the email is checked after a short pause and the advisor's FULL NAME is shown (req 11 rule);
 * the confirm button only enables once a valid advisor is found.
 * mode: 'add' | 'remove'. onDone() is called after a successful add/remove so the page can reload.
 */
export default function AdvisorEmailModal({ mode, open, onClose, onDone }) {
  const isAdd = mode === 'add';
  const toast = useToast();
  const [email, setEmail] = useState('');
  const debounced = useDebounce(email.trim().toLowerCase(), 400);
  const [check, setCheck] = useState({ state: 'idle' }); // idle | checking | found | error
  const [saving, setSaving] = useState(false);
  const latest = useRef('');

  // Reset every time the modal opens.
  useEffect(() => {
    if (open) {
      setEmail('');
      setCheck({ state: 'idle' });
      setSaving(false);
    }
  }, [open]);

  useEffect(() => {
    latest.current = debounced;
    if (!debounced || !debounced.includes('@')) {
      setCheck({ state: 'idle' });
      return;
    }
    if (!debounced.endsWith(STAFF_DOMAIN)) {
      setCheck({ state: 'error', message: `Advisor emails end with ${STAFF_DOMAIN}`, onField: true });
      return;
    }
    setCheck({ state: 'checking' });
    const run = isAdd ? findAdvisorToAdd(debounced) : findAdvisorToRemove(debounced);
    run
      .then((advisor) => latest.current === debounced && setCheck({ state: 'found', advisor }))
      .catch((err) => latest.current === debounced && setCheck({ state: 'error', message: errorMessage(err), onField: isAboutTheEmail(err) }));
  }, [debounced, isAdd]);

  const ready = check.state === 'found' && check.advisor.email === email.trim().toLowerCase();

  const submit = async () => {
    if (!ready) return;
    setSaving(true);
    try {
      if (isAdd) {
        await addAdvisor(check.advisor.email);
        toast(`${check.advisor.fullName} added to the advising system. Email sent.`);
      } else {
        const { unassignedStudents } = await removeAdvisor(check.advisor.email);
        toast(
          `${check.advisor.fullName} removed from the advising system. Email sent.` +
            (unassignedStudents ? ` ${unassignedStudents} student${unassignedStudents > 1 ? 's are' : ' is'} now unassigned.` : '')
        );
      }
      onDone?.();
      onClose();
    } catch (err) {
      setCheck({ state: 'error', message: errorMessage(err), onField: isAboutTheEmail(err) });
      setSaving(false);
    }
  };

  const assigned = check.advisor?.assignedCount ?? 0;

  return (
    <Modal
      open={open}
      onClose={onClose}
      title={isAdd ? 'Add an Advisor' : 'Remove an Advisor'}
      className="m05-pop"
      description={
        isAdd
          ? "Type the advisor's GUC email. Their name appears once the email is found."
          : 'Type the GUC email of an advisor who is in the advising system.'
      }
      footer={
        <>
          <Button variant="ghost" onClick={onClose}>
            Cancel
          </Button>
          <Button
            variant={isAdd ? 'primary' : 'danger'}
            icon={isAdd ? 'plus' : 'trash'}
            disabled={!ready}
            loading={saving}
            onClick={submit}
          >
            {isAdd ? 'Add advisor' : 'Remove advisor'}
          </Button>
        </>
      }
    >
      <form
        onSubmit={(e) => {
          e.preventDefault();
          submit();
        }}
        className="m05-pop__body"
      >
        <TextField
          label="Advisor's GUC email"
          icon="mail"
          type="email"
          placeholder={`name${STAFF_DOMAIN}`}
          value={email}
          onChange={(e) => setEmail(e.target.value)}
          autoFocus
          autoComplete="off"
          error={check.state === 'error' && check.onField ? check.message : undefined}
        />
        {check.state === 'checking' && <Spinner label="Checking email…" size={16} />}
        {check.state === 'error' && !check.onField && <Alert tone="danger">{check.message}</Alert>}
        {check.state === 'found' && (
          <Alert tone={isAdd ? 'success' : 'warning'} title={`${isAdd ? 'Found' : 'Remove'}: ${check.advisor.fullName}`}>
            {check.advisor.email}
            {!isAdd &&
              (assigned > 0
                ? ` · ${assigned} assigned student${assigned > 1 ? 's' : ''} will become unassigned and need a new advisor.`
                : ' · No assigned students.')}
          </Alert>
        )}
        {!isAdd && <p className="m05-pop__fine">Removing does not delete the advisor's account or their previous actions in the schedule activity history.</p>}
        {isAdd && <p className="m05-pop__fine">The advisor receives an email when they are added or removed.</p>}
      </form>
    </Modal>
  );
}

/**
 * Whether an error is about the typed email (unknown, deactivated, not an advisor, already added: shown under the
 * email field) rather than the connection or the server (no answer / 5xx: shown in the red box).
 */
function isAboutTheEmail(err) {
  const status = err?.response?.status;
  if (!err?.response) return !err?.isAxiosError; // findAdvisorToRemove's own "No advisor … uses this GUC email"
  return status >= 400 && status < 500;
}

/** Req 11: the backend says who owns the email (and refuses unknown / non-advisor / already-added emails). */
async function findAdvisorToAdd(email) {
  const { advisor } = await lookupAdvisor(email);
  return advisor;
}

/** Req 12: the advisor must currently be in the advising system. */
async function findAdvisorToRemove(email) {
  const { items } = await fetchAdvisors({ inSystem: 'true', search: email, limit: 100 });
  const advisor = items.find((a) => a.email === email);
  if (!advisor) throw new Error('No advisor in the advising system uses this GUC email');
  return advisor;
}
