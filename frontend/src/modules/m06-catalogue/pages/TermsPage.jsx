import { useCallback, useEffect, useLayoutEffect, useMemo, useRef, useState } from 'react';
import {
  Alert,
  Button,
  Card,
  CardHeader,
  ConfirmDialog,
  DateField,
  EmptyState,
  PageHeader,
  PageState,
  Select,
  Skeleton,
  Switch,
  useToast,
} from '../../../components/ui';
import { errorMessage } from '../../../api/client.js';
import { useApi } from '../../../hooks';
import { createTerm, fetchTerms, updateTerm } from '../termsApi.js';
import TermPicker from '../components/TermPicker.jsx';
import TermCalendar from '../components/TermCalendar.jsx';
import ImportantDates from '../components/ImportantDates.jsx';
import { SEASON_OPTIONS, emptyForm, formFromTerm, yearOptions } from '../termUtils.js';
import { initialMonth, monthOf, termModel, todayDay } from '../termDates.js';
import '../terms.css';

const NEW = 'new';
const COLLAPSE_KEY = 'm06-terms-dates-collapsed';
const readCollapsed = () => {
  try {
    return window.localStorage.getItem(COLLAPSE_KEY) === '1';
  } catch {
    return false; // storage blocked: the sidebar starts open
  }
};
const writeCollapsed = (v) => {
  try {
    window.localStorage.setItem(COLLAPSE_KEY, v ? '1' : '0');
  } catch {
    // storage blocked: the choice lasts until the page reloads
  }
};

/** true while the window is at least `min` px wide */
function useWide(min) {
  const query = `(min-width: ${min}px)`;
  const [wide, setWide] = useState(() => (typeof window === 'undefined' || !window.matchMedia ? true : window.matchMedia(query).matches));
  useEffect(() => {
    if (!window.matchMedia) return undefined;
    const mq = window.matchMedia(query);
    const on = () => setWide(mq.matches);
    mq.addEventListener?.('change', on);
    return () => mq.removeEventListener?.('change', on);
  }, [query]);
  return wide;
}

/**
 * Academic Terms (Module 6, admin): reqs 16 (create) and 17 (edit).
 * HEADER  "Academic Terms" · right: Edit dates, New term, the bell (PageHeader).
 *         Under the title: the Term dropdown (TermPicker): every term, newest first; "Set … as current" at the bottom of its list.
 * BODY    the selected term as ONE month calendar (TermCalendar) + the "Important dates" sidebar (ImportantDates),
 *         which collapses to a 64px rail (remembered). A sidebar date shows its month and highlights the day.
 *         Edit dates / New term turn the body into the existing form (Cancel / Save); "Set as current" asks first.
 * Validation, the current-term logic and the API calls are unchanged.
 */
/** The page's shape while it loads: the term picker, the calendar and the important dates beside it. */
function TermsSkeleton() {
  return (
    <div className="m06-terms" role="status" aria-busy="true" aria-label="Loading terms">
      <div aria-hidden="true">
        <Skeleton width={300} height={40} />
      </div>
      <div className="m06-terms__body" aria-hidden="true">
        <Skeleton width="100%" height={640} className="ot-skel--block" />
        <Skeleton width="100%" height={420} className="ot-skel--block" />
      </div>
    </div>
  );
}

export default function TermsPage() {
  const toast = useToast();

  // The terms: read once for the first view (one skeleton of the calendar + the dates, or an error with "Try again"); after a
  // save or "Set as current" they are read again WITHOUT leaving the page (`local` replaces the first answer).
  const q = useApi(() => fetchTerms(), []);
  const [local, setLocal] = useState(null);
  const [refreshError, setRefreshError] = useState('');
  const terms = local ?? q.data ?? [];
  const loading = !q.ready;

  const [selectedId, setSelectedId] = useState(null); // a term _id, or NEW
  const [editing, setEditing] = useState(false);
  const [form, setForm] = useState(emptyForm);
  const [saving, setSaving] = useState(false);
  const [formError, setFormError] = useState('');
  const [fieldErrors, setFieldErrors] = useState({});
  const [termTaken, setTermTaken] = useState(''); // "Winter 2027/2028 already exists…": about Academic year + Season together
  const [confirmCurrent, setConfirmCurrent] = useState(false);
  const [settingCurrent, setSettingCurrent] = useState(false);
  const [actionError, setActionError] = useState('');

  // the calendar: which month, which day to highlight, and the sidebar's open / rail state
  const today = todayDay();
  const [month, setMonth] = useState(() => monthOf(today));
  const [flash, setFlash] = useState(null); // { t, n }
  const [collapsed, setCollapsed] = useState(readCollapsed);
  const wide = useWide(1100);
  const calRef = useRef(null);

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
    setTermTaken('');
    setActionError('');
    setEditing(false);
    // another term: the calendar opens on this month (current term) or the month its teaching starts
    setMonth(initialMonth(term));
    setFlash(null);
  }, []);

  const startNew = () => {
    setSelectedId(NEW);
    setForm(emptyForm);
    setFormError('');
    setFieldErrors({});
    setTermTaken('');
    setEditing(true);
  };

  // Open the current term (or the newest, or the one just saved). Used by the first view and after a reload.
  const openFrom = useCallback(
    (items, idToSelect) => {
      const pick = items.find((t) => t._id === idToSelect) || items.find((t) => t.isCurrent) || items[0];
      if (pick) select(pick);
      else setSelectedId(null); // no terms yet: the empty state offers "New term"
    },
    [select]
  );
  const opened = useRef(false);
  useLayoutEffect(() => {
    // before the first paint, so the calendar opens on the right month and nothing jumps
    if (!q.data || opened.current) return;
    opened.current = true;
    openFrom(q.data);
  }, [q.data, openFrom]);

  const load = useCallback(
    async (idToSelect) => {
      try {
        setRefreshError('');
        const items = await fetchTerms();
        setLocal(items);
        openFrom(items, idToSelect);
      } catch (err) {
        setRefreshError(errorMessage(err));
      }
    },
    [openFrom]
  );

  const setField = (name) => (value) => {
    const next = value && value.target ? value.target.value : value;
    setForm((f) => ({ ...f, [name]: next }));
    setFieldErrors((e) => ({ ...e, [name]: undefined }));
    if (name === 'academicYear' || name === 'season') setTermTaken('');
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

  const save = async () => {
    setFormError('');
    setFieldErrors({});
    setTermTaken('');

    const missing = Object.keys(emptyForm).filter((k) => k !== 'isCurrent' && !form[k]);
    if (missing.length) {
      setFieldErrors(Object.fromEntries(missing.map((k) => [k, 'Required']))); // shown under each field, no red box
      return;
    }

    // the two deadlines must fall inside the term (dates are "YYYY-MM-DD": compared as calendar days, the last day is allowed);
    // the server checks the same, this just shows the message under the field without a round trip
    const day = (v) => String(v).slice(0, 10);
    const outside = (v) => day(v) < day(form.termStart) || day(v) > day(form.termEnd);
    const bad = {};
    if (outside(form.advisingDeadline)) bad.advisingDeadline = 'The advising deadline must be inside the term';
    if (outside(form.swapDeadline)) bad.swapDeadline = 'The swap deadline must be inside the term';
    if (Object.keys(bad).length) {
      setFieldErrors(bad); // shown under each date, no red box
      return;
    }

    try {
      setSaving(true);
      const saved = selectedId === NEW ? await createTerm(form) : await updateTerm(selectedId, form);
      toast('Term saved');
      await load(saved._id);
    } catch (err) {
      // The backend returns { message, details: { field: message } } for validation errors: shown under those fields.
      // The red box is only for an answer about no field of this form.
      const details = err?.response?.data?.details || {};
      // the same season + year already exists: ONE sentence under the Term row, both fields outlined (never the raw field name)
      if (err?.response?.status === 409 && /already exists/i.test(err?.response?.data?.message || '')) {
        setTermTaken(`${form.season} ${form.academicYear} already exists. Pick another season or academic year.`);
        return;
      }
      setFieldErrors(details);
      setFormError(Object.keys(details).some((k) => k in emptyForm) ? '' : errorMessage(err));
    } finally {
      setSaving(false);
    }
  };

  const isNew = selectedId === NEW;
  // the shared calendar field (components/ui/Calendar.jsx) instead of the browser's date input
  const date = (field, label) => <DateField id={`m06-date-${field}`} label={label} value={form[field] ?? ''} onChange={setField(field)} error={fieldErrors[field]} />;

  const model = useMemo(() => (selectedTerm ? termModel(selectedTerm, today) : null), [selectedTerm, today]);

  // a sidebar date: show its month and highlight the day for a moment
  const pickDate = (e) => {
    setMonth(monthOf(e.t));
    setFlash({ t: e.t, n: Date.now() });
    if (!wide) {
      const reduce = window.matchMedia?.('(prefers-reduced-motion: reduce)').matches;
      calRef.current?.scrollIntoView({ block: 'start', behavior: reduce ? 'auto' : 'smooth' });
    }
  };
  useEffect(() => {
    if (!flash) return undefined;
    const id = window.setTimeout(() => setFlash(null), 1800);
    return () => window.clearTimeout(id);
  }, [flash]);

  const toggleDates = () =>
    setCollapsed((v) => {
      writeCollapsed(!v);
      return !v;
    });

  const showBody = true;

  return (
    <>
      <PageHeader
        title="Academic Terms"
        className="m06-terms-head"
        actions={
          <>
            <Button variant="secondary" icon="pencil" onClick={() => setEditing(true)} disabled={loading || !selectedTerm || editing}>
              Edit dates
            </Button>
            <Button variant="primary" icon="plus" onClick={startNew} disabled={loading}>
              New term
            </Button>
          </>
        }
      />

      <PageState request={q} skeleton={<TermsSkeleton />} errorTitle="Could not load terms">
      {() => (
      <>
      {refreshError && (
        <Alert tone="danger" title="Could not refresh the terms">
          {refreshError}{' '}
          <Button size="sm" variant="secondary" onClick={() => load(selectedId)}>
            Try again
          </Button>
        </Alert>
      )}

      {showBody && (
        <div className={`m06-terms${editing ? ' is-editing' : ''}`}>
          {sortedTerms.length > 0 && !isNew && (
            <TermPicker terms={sortedTerms} selectedId={selectedId} onSelect={select} onSetCurrent={() => setConfirmCurrent(true)} />
          )}

          {actionError && <Alert tone="danger">{actionError}</Alert>}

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

          {!editing && selectedTerm && model && (
            <div className="m06-terms__body">
              <div ref={calRef} className="m06-terms__cal">
                <TermCalendar model={model} month={month} onMonth={setMonth} today={today} flash={flash} />
              </div>
              <ImportantDates model={model} today={today} collapsed={collapsed} canCollapse={wide} onToggle={toggleDates} onPick={pickDate} />
            </div>
          )}

          {editing && (
            <Card className="m06-term-details">
              <CardHeader title={isNew ? 'New term' : `Edit ${selectedTerm?.name ?? 'term'}`} icon={isNew ? 'plus' : 'pencil'} />

              <div className="m06-term-scroll">
                {formError && <Alert tone="danger">{formError}</Alert>}

                <section className="m06-term-section">
                  <h3 className="m06-term-section__title">Term</h3>
                  <div className={`m06-term-grid m06-term-grid--3${termTaken ? ' has-taken' : ''}`}>
                    <Select
                      label="Academic year"
                      icon="calendar"
                      options={yearOptions(form.academicYear)}
                      value={form.academicYear}
                      onChange={setField('academicYear')}
                      placeholder="Select year"
                      error={fieldErrors.academicYear}
                    />
                    <Select label="Season" options={SEASON_OPTIONS} value={form.season} onChange={setField('season')} placeholder="Select season" error={fieldErrors.season} />
                    <div className="ot-field m06-term-switch">
                      <span aria-hidden="true">&nbsp;</span>
                      <div className="m06-term-switch__ctl">
                        <Switch label="Current term" checked={form.isCurrent} onChange={setField('isCurrent')} />
                      </div>
                    </div>
                    {termTaken && (
                      <p className="m06-term-taken" role="alert">
                        {termTaken}
                      </p>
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
              </div>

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
      )}
      </>
      )}
      </PageState>

      <ConfirmDialog
        open={confirmCurrent && Boolean(selectedTerm)}
        title={`Make ${selectedTerm?.name ?? 'This Term'} the Current Term?`}
        tone="primary"
        confirmLabel="Set as current"
        loading={settingCurrent}
        onClose={() => !settingCurrent && setConfirmCurrent(false)}
        onConfirm={setAsCurrent}
      >
        Schedules, requests and deadlines switch to it.
      </ConfirmDialog>
    </>
  );
}
