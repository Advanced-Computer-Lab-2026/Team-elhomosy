import { useCallback, useEffect, useMemo, useState } from 'react';
import {
  Alert,
  Button,
  Card,
  CardHeader,
  ConfirmDialog,
  DateField,
  EmptyState,
  PageHeader,
  Select,
  Spinner,
  Switch,
  useToast,
} from '../../../components/ui';
import { errorMessage } from '../../../api/client.js';
import { createTerm, fetchTerms, updateTerm } from '../termsApi.js';
import TermCard, { MoreTerms } from '../components/TermCard.jsx';
import TermOverview from '../components/TermOverview.jsx';
import { SEASON_OPTIONS, emptyForm, formFromTerm, yearOptions } from '../termUtils.js';
import '../terms.css';

const NEW = 'new';
const VISIBLE_TERMS = 5; // newer terms shown in the strip; older ones go under "More"

/**
 * Academic Terms (Module 6, admin): reqs 16 (create) and 17 (edit).
 * HEADER "Academic Terms" + "+ New term" (opens the form empty).
 * TOP    one strip of term chips, newest first (the newest five, older ones under "More"). It never wraps; on
 *        narrow screens it scrolls sideways. The selected chip has a primary border.
 * BELOW  the selected term in ONE card (TermOverview): name, week of teaching, timeline, periods and deadlines.
 *        "Edit dates" turns it into the existing form (Cancel / Save); "Set as current" asks first.
 * Validation, the current-term logic and the API calls are unchanged.
 */
export default function TermsPage() {
  const toast = useToast();

  const [terms, setTerms] = useState([]);
  const [loading, setLoading] = useState(true);
  const [loadError, setLoadError] = useState('');

  const [selectedId, setSelectedId] = useState(null); // a term _id, or NEW
  const [editing, setEditing] = useState(false);
  const [form, setForm] = useState(emptyForm);
  const [saving, setSaving] = useState(false);
  const [formError, setFormError] = useState('');
  const [fieldErrors, setFieldErrors] = useState({});
  const [confirmCurrent, setConfirmCurrent] = useState(false);
  const [settingCurrent, setSettingCurrent] = useState(false);
  const [actionError, setActionError] = useState('');

  const selectedTerm = useMemo(() => terms.find((t) => t._id === selectedId) || null, [terms, selectedId]);
  // Newest first: by academic year, then Summer > Spring > Winter within a year
  const sortedTerms = useMemo(
    () =>
      [...terms].sort(
        (a, b) =>
          String(b.academicYear).localeCompare(String(a.academicYear)) || new Date(b.termStart) - new Date(a.termStart)
      ),
    [terms]
  );

  const select = useCallback((term) => {
    setSelectedId(term._id);
    setForm(formFromTerm(term));
    setFormError('');
    setFieldErrors({});
    setActionError('');
    setEditing(false);
  }, []);

  const startNew = () => {
    setSelectedId(NEW);
    setForm(emptyForm);
    setFormError('');
    setFieldErrors({});
    setEditing(true);
  };

  // Load all terms once; open the current one (or the newest) on the right.
  const load = useCallback(
    async (idToSelect) => {
      try {
        setLoading(true);
        setLoadError('');
        const items = await fetchTerms();
        setTerms(items);
        const pick = items.find((t) => t._id === idToSelect) || items.find((t) => t.isCurrent) || items[0];
        if (pick) select(pick);
        else setSelectedId(null); // no terms yet: the empty state offers "New term"
      } catch (err) {
        setLoadError(errorMessage(err));
      } finally {
        setLoading(false);
      }
    },
    [select]
  );

  useEffect(() => {
    load();
  }, [load]);

  const setField = (name) => (value) => {
    const next = value && value.target ? value.target.value : value;
    setForm((f) => ({ ...f, [name]: next }));
    setFieldErrors((e) => ({ ...e, [name]: undefined }));
  };

  const cancel = () => {
    if (selectedTerm) select(selectedTerm);
    else if (sortedTerms[0]) select(sortedTerms[0]);
    else {
      setSelectedId(null);
      setEditing(false);
    }
  };

  // "Set as current": the same update as ticking "Current term" in the form (the backend keeps only one current).
  const setAsCurrent = async () => {
    const term = selectedTerm;
    try {
      setSettingCurrent(true);
      setActionError('');
      await updateTerm(term._id, { ...formFromTerm(term), isCurrent: true });
      setConfirmCurrent(false);
      toast(`${term.name} is now the current term`);
      await load(term._id);
    } catch (err) {
      setConfirmCurrent(false);
      setActionError(errorMessage(err));
    } finally {
      setSettingCurrent(false);
    }
  };
  const currentTerm = terms.find((t) => t.isCurrent);

  const save = async () => {
    setFormError('');
    setFieldErrors({});

    const missing = Object.keys(emptyForm).filter((k) => k !== 'isCurrent' && !form[k]);
    if (missing.length) {
      setFieldErrors(Object.fromEntries(missing.map((k) => [k, 'Required'])));
      setFormError('Please fill in every field.');
      return;
    }

    try {
      setSaving(true);
      const saved = selectedId === NEW ? await createTerm(form) : await updateTerm(selectedId, form);
      toast('Term saved');
      await load(saved._id);
    } catch (err) {
      setFormError(errorMessage(err));
      // The backend returns { message, details: { field: message } } for validation errors
      setFieldErrors(err?.response?.data?.details || {});
    } finally {
      setSaving(false);
    }
  };

  const isNew = selectedId === NEW;
  // the shared calendar field (components/ui/Calendar.jsx) instead of the browser's date input
  const date = (field, label) => <DateField label={label} value={form[field] ?? ''} onChange={setField(field)} error={fieldErrors[field]} />;

  return (
    <>
      <PageHeader
        title="Academic Terms"
        subtitle="Create terms and set their dates, deadlines and which one is current."
        actions={
          <Button variant="primary" icon="plus" onClick={startNew} disabled={loading}>
            New term
          </Button>
        }
      />

      {loading && <Spinner />}

      {!loading && loadError && (
        <Alert tone="danger" title="Could not load terms">
          {loadError}{' '}
          <Button size="sm" variant="secondary" onClick={() => load(selectedId)}>
            Try again
          </Button>
        </Alert>
      )}

      {!loading && !loadError && (
        <div className="m06-terms">
          {/* TOP: one strip of term chips, newest first: the newest five, older ones under "More". Never wraps. */}
          {sortedTerms.length > 0 && (
            <nav className="m06-terms__strip" aria-label="Academic terms">
              {sortedTerms.slice(0, VISIBLE_TERMS).map((term) => (
                <TermCard key={term._id} term={term} selected={term._id === selectedId} onSelect={() => select(term)} />
              ))}
              {sortedTerms.length > VISIBLE_TERMS && <MoreTerms terms={sortedTerms.slice(VISIBLE_TERMS)} selectedId={selectedId} onSelect={select} />}
            </nav>
          )}

          <div className="m06-terms__main">
            {actionError && <Alert tone="danger">{actionError}</Alert>}

            {!editing && selectedTerm && (
              <TermOverview term={selectedTerm} onEdit={() => setEditing(true)} onSetCurrent={() => setConfirmCurrent(true)} settingCurrent={settingCurrent} />
            )}

            {!editing && !selectedTerm && terms.length === 0 && (
              <EmptyState
                icon="calendar"
                title="No terms yet"
                description="Create the first academic term: its dates, teaching weeks and deadlines."
                action={
                  <Button variant="primary" icon="plus" onClick={startNew}>
                    New term
                  </Button>
                }
              />
            )}

            {editing && (
              <Card className="m06-term-details">
                <CardHeader title={isNew ? 'New term' : `Edit ${selectedTerm?.name ?? 'term'}`} icon={isNew ? 'plus' : 'pencil'} />

                {formError && <Alert tone="danger">{formError}</Alert>}

                <section className="m06-term-section">
                  <h3 className="m06-term-section__title">Term</h3>
                  <div className="m06-term-grid m06-term-grid--3">
                    <Select
                      label="Academic year"
                      icon="calendar"
                      options={yearOptions(form.academicYear)}
                      value={form.academicYear}
                      onChange={setField('academicYear')}
                      placeholder="Select year"
                    />
                    <Select label="Season" options={SEASON_OPTIONS} value={form.season} onChange={setField('season')} placeholder="Select season" />
                    <div className="m06-term-switch">
                      <Switch label="Current term" checked={form.isCurrent} onChange={setField('isCurrent')} />
                    </div>
                  </div>
                </section>

                <section className="m06-term-section">
                  <h3 className="m06-term-section__title">Dates</h3>
                  <div className="m06-term-grid m06-term-grid--2">
                    {date('termStart', 'Term start')}
                    {date('termEnd', 'Term end')}
                    {date('teachingStart', 'Teaching start')}
                    {date('teachingEnd', 'Teaching end')}
                  </div>
                </section>

                <section className="m06-term-section">
                  <h3 className="m06-term-section__title">Deadlines</h3>
                  <div className="m06-term-grid m06-term-grid--2">
                    {date('advisingDeadline', 'Advising deadline')}
                    {date('swapDeadline', 'Normal-student swap deadline')}
                  </div>
                </section>

                <div className="m06-term-actions">
                  <Button variant="ghost" onClick={cancel} disabled={saving}>
                    Cancel
                  </Button>
                  <Button variant="primary" icon="check" onClick={save} loading={saving}>
                    {isNew ? 'Create term' : 'Save term'}
                  </Button>
                </div>
              </Card>
            )}
          </div>
        </div>
      )}

      <ConfirmDialog
        open={confirmCurrent && Boolean(selectedTerm)}
        title={`Make ${selectedTerm?.name ?? 'this term'} the current term?`}
        tone="primary"
        confirmLabel="Set as current"
        loading={settingCurrent}
        onClose={() => !settingCurrent && setConfirmCurrent(false)}
        onConfirm={setAsCurrent}
      >
        {currentTerm && currentTerm._id !== selectedTerm?._id
          ? `${currentTerm.name} stops being the current term. Schedules, requests and deadlines will use ${selectedTerm?.name}.`
          : `Schedules, requests and deadlines will use ${selectedTerm?.name}.`}
      </ConfirmDialog>
    </>
  );
}
