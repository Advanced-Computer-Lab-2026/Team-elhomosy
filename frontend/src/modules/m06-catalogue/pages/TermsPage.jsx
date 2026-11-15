import { useCallback, useEffect, useMemo, useState } from 'react';
import {
  Alert,
  Button,
  Card,
  CardHeader,
  EmptyState,
  PageHeader,
  Select,
  Spinner,
  Switch,
  TextField,
  useToast,
} from '../../../components/ui';
import { errorMessage } from '../../../api/client.js';
import { createTerm, fetchTerms, updateTerm } from '../termsApi.js';
import TermCard from '../components/TermCard.jsx';
import TermTimeline from '../components/TermTimeline.jsx';
import { SEASON_OPTIONS, emptyForm, formFromTerm, yearOptions } from '../termUtils.js';

const NEW = 'new';

/** Academic Terms: timeline, list of terms, and one form that creates (req 16) or edits (req 17). */
export default function TermsPage() {
  const toast = useToast();

  const [terms, setTerms] = useState([]);
  const [loading, setLoading] = useState(true);
  const [loadError, setLoadError] = useState('');

  const [selectedId, setSelectedId] = useState(null); // a term _id, or NEW
  const [form, setForm] = useState(emptyForm);
  const [saving, setSaving] = useState(false);
  const [formError, setFormError] = useState('');
  const [fieldErrors, setFieldErrors] = useState({});

  const selectedTerm = useMemo(() => terms.find((t) => t._id === selectedId) || null, [terms, selectedId]);

  const select = useCallback((term) => {
    setSelectedId(term._id);
    setForm(formFromTerm(term));
    setFormError('');
    setFieldErrors({});
  }, []);

  const startNew = () => {
    setSelectedId(NEW);
    setForm(emptyForm);
    setFormError('');
    setFieldErrors({});
  };

  // Load all terms once; open the current one (or the newest) in the form.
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
    else if (terms[0]) select(terms[0]);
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
  const title = isNew ? 'New term' : selectedTerm ? `Edit ${selectedTerm.name}` : 'Term';

  return (
    <>
      <PageHeader
        title="Academic Terms"
        actions={
          <Button icon="plus" onClick={startNew}>
            New term
          </Button>
        }
      />

      {loading && <Spinner />}

      {!loading && loadError && (
        <Alert tone="danger" title="Could not load terms">
          {loadError}
        </Alert>
      )}

      {!loading && !loadError && (
        <div style={{ display: 'flex', flexDirection: 'column', gap: 'var(--space-5)' }}>
          {selectedTerm ? (
            <Card>
              <CardHeader title={`${selectedTerm.name} timeline`} icon="clock" />
              <TermTimeline term={selectedTerm} />
            </Card>
          ) : (
            terms.length === 0 && (
              <EmptyState
                icon="calendar"
                title="No terms yet"
                description="Create the first academic term with the form below."
              />
            )
          )}

          {terms.length > 0 && (
            <section>
              <h2 style={{ fontSize: 16, margin: '0 0 var(--space-3)' }}>
                All terms <span style={{ fontWeight: 400, opacity: 0.7, fontSize: 13 }}>Select a term to edit it below</span>
              </h2>
              <div
                style={{
                  display: 'grid',
                  gridTemplateColumns: 'repeat(auto-fit, minmax(280px, 1fr))',
                  gap: 'var(--space-4)',
                }}
              >
                {terms.map((term) => (
                  <TermCard key={term._id} term={term} selected={term._id === selectedId} onSelect={() => select(term)} />
                ))}
              </div>
            </section>
          )}

          <Card>
            <CardHeader title={title} icon="pencil" req={isNew ? 'Req 16' : 'Req 17'} />

            {formError && (
              <Alert tone="danger">{formError}</Alert>
            )}

            <div
              style={{
                display: 'grid',
                gridTemplateColumns: 'repeat(auto-fit, minmax(200px, 1fr))',
                gap: 'var(--space-4)',
                margin: 'var(--space-4) 0',
              }}
            >
              <Select
                label="Academic year"
                icon="calendar"
                options={yearOptions(form.academicYear)}
                value={form.academicYear}
                onChange={setField('academicYear')}
                placeholder="Select year"
              />
              <Select
                label="Season"
                options={SEASON_OPTIONS}
                value={form.season}
                onChange={setField('season')}
                placeholder="Select season"
              />
              <TextField
                label="Term start"
                type="date"
                value={form.termStart}
                onChange={setField('termStart')}
                error={fieldErrors.termStart}
              />
              <TextField
                label="Term end"
                type="date"
                value={form.termEnd}
                onChange={setField('termEnd')}
                error={fieldErrors.termEnd}
              />
              <TextField
                label="Teaching start"
                type="date"
                value={form.teachingStart}
                onChange={setField('teachingStart')}
                error={fieldErrors.teachingStart}
              />
              <TextField
                label="Teaching end"
                type="date"
                value={form.teachingEnd}
                onChange={setField('teachingEnd')}
                error={fieldErrors.teachingEnd}
              />
              <TextField
                label="Advising deadline"
                type="date"
                value={form.advisingDeadline}
                onChange={setField('advisingDeadline')}
                error={fieldErrors.advisingDeadline}
              />
              <TextField
                label="Normal-student swap deadline"
                type="date"
                value={form.swapDeadline}
                onChange={setField('swapDeadline')}
                error={fieldErrors.swapDeadline}
              />
            </div>

            <div
              style={{
                display: 'flex',
                alignItems: 'center',
                justifyContent: 'space-between',
                gap: 'var(--space-3)',
                flexWrap: 'wrap',
              }}
            >
              <Switch label="Current term" checked={form.isCurrent} onChange={setField('isCurrent')} />
              <div style={{ display: 'flex', gap: 'var(--space-3)' }}>
                <Button variant="ghost" onClick={cancel} disabled={saving}>
                  Cancel
                </Button>
                <Button icon="check" onClick={save} loading={saving}>
                  Save term
                </Button>
              </div>
            </div>
          </Card>
        </div>
      )}
    </>
  );
}
