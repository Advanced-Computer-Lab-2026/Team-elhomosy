import { useCallback, useEffect, useMemo, useState } from 'react';
import {
  Alert,
  Badge,
  Button,
  Card,
  CardHeader,
  EmptyState,
  Icon,
  KeyValue,
  PageHeader,
  Select,
  Spinner,
  Switch,
  TextField,
  useToast,
} from '../../../components/ui';
import { errorMessage } from '../../../api/client.js';
import { createTerm, fetchTerms, updateTerm } from '../termsApi.js';
import TermCard, { MoreTerms } from '../components/TermCard.jsx';
import TermTimeline from '../components/TermTimeline.jsx';
import { SEASON_OPTIONS, emptyForm, formFromTerm, formatFull, yearOptions } from '../termUtils.js';
import '../terms.css';

const NEW = 'new';
const VISIBLE_TERMS = 5; // newer terms shown in the strip; older ones go under "More"

/**
 * Academic Terms (Module 6, admin): reqs 16 (create) and 17 (edit).
 * TOP   one strip of terms, newest first (the newest five, older ones under "More"), then "New term". It never
 *       wraps; on narrow screens it scrolls sideways. The selected term is highlighted.
 * BELOW the selected term, full width: its timeline, then its details in sections (Term, Dates, Deadlines). The
 *       details are read-only until "Edit" turns them into the form fields (Cancel / Save). "New term" opens the
 *       same form empty.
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
        else startNew();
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
    else startNew();
  };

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
  const date = (field, label) =>
    editing ? (
      <TextField label={label} type="date" value={form[field]} onChange={setField(field)} error={fieldErrors[field]} />
    ) : (
      <KeyValue label={label} value={selectedTerm?.[field] ? formatFull(selectedTerm[field]) : '—'} />
    );

  return (
    <>
      <PageHeader title="Academic Terms" subtitle="Create terms and set their dates, deadlines and which one is current." />

      {loading && <Spinner />}

      {!loading && loadError && (
        <Alert tone="danger" title="Could not load terms">
          {loadError}
        </Alert>
      )}

      {!loading && !loadError && (
        <div className="m06-terms">
          {/* TOP: one strip, newest first: the newest five, older ones under "More", then "New term". Never wraps. */}
          <nav className="m06-terms__strip" aria-label="Academic terms">
            {sortedTerms.slice(0, VISIBLE_TERMS).map((term) => (
              <TermCard key={term._id} term={term} selected={term._id === selectedId} onSelect={() => select(term)} />
            ))}
            {sortedTerms.length > VISIBLE_TERMS && <MoreTerms terms={sortedTerms.slice(VISIBLE_TERMS)} selectedId={selectedId} onSelect={select} />}
            <button type="button" className={`m06-term-pill m06-term-pill--new${isNew ? ' is-selected' : ''}`} onClick={startNew} aria-pressed={isNew}>
              <Icon name="plus" size={15} />
              New term
            </button>
          </nav>

          {/* BELOW, full width: the selected term (or the new one) */}
          <div className="m06-terms__main">
            {selectedTerm && !isNew && (
              <Card>
                <CardHeader title={`${selectedTerm.name} timeline`} icon="clock" />
                <TermTimeline term={selectedTerm} />
              </Card>
            )}

            {terms.length === 0 && !isNew ? (
              <EmptyState icon="calendar" title="No terms yet" description="Create the first academic term." />
            ) : (
              <Card className="m06-term-details">
                <CardHeader
                  title={isNew ? 'New term' : selectedTerm?.name ?? 'Term'}
                  icon={editing ? 'pencil' : 'calendar'}
                  req={isNew ? 'Req 16' : 'Req 17'}
                  action={
                    !editing && selectedTerm ? (
                      <Button size="sm" icon="pencil" onClick={() => setEditing(true)}>
                        Edit
                      </Button>
                    ) : null
                  }
                />

                {formError && <Alert tone="danger">{formError}</Alert>}

                <section className="m06-term-section">
                  <h3 className="m06-term-section__title">Term</h3>
                  <div className="m06-term-grid m06-term-grid--3">
                    {editing ? (
                      <>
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
                      </>
                    ) : (
                      <>
                        <KeyValue label="Academic year" value={selectedTerm?.academicYear ?? '—'} />
                        <KeyValue label="Season" value={selectedTerm?.season ?? '—'} />
                        <KeyValue
                          label="Current term"
                          value={selectedTerm?.isCurrent ? <Badge tone="success">Current term</Badge> : <Badge tone="neutral">Not current</Badge>}
                        />
                      </>
                    )}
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

                {editing && (
                  <div className="m06-term-actions">
                    <Button variant="ghost" onClick={cancel} disabled={saving}>
                      Cancel
                    </Button>
                    <Button variant="primary" icon="check" onClick={save} loading={saving}>
                      {isNew ? 'Create term' : 'Save term'}
                    </Button>
                  </div>
                )}
              </Card>
            )}
          </div>
        </div>
      )}
    </>
  );
}
