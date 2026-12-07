import { useEffect, useId, useState } from 'react';
import { Alert, Button, DateField, Icon, Modal, Select, Spinner, TextField, useToast } from '../../../components/ui';
import { errorMessage } from '../../../api/client';
import { addOfficeHours, fetchOfficeHours } from '../api';
import { WEEK_DAYS, dayList, dayMonth, longDay, plural } from '../dates';

const MEETING_MINUTES = 20; // fixed for now (services/appointmentRules.js on the backend)

// every 20 minutes from 07:00 to 20:00
const TIMES = Array.from({ length: (20 - 7) * 3 + 1 }, (_, i) => {
  const m = 7 * 60 + i * MEETING_MINUTES;
  return `${String(Math.floor(m / 60)).padStart(2, '0')}:${String(m % 60).padStart(2, '0')}`;
});
const FROM_OPTIONS = TIMES.slice(0, -1);
const TO_OPTIONS = TIMES.slice(1);

const emptyForm = (ctx) => ({
  days: [],
  from: '10:00',
  to: '12:00',
  startDate: ctx?.today ?? '',
  until: 'deadline',
  untilDate: '',
  place: ctx?.lastPlace ?? '',
});

/**
 * "Add office hours" pop-up. While the advisor fills it in, a dry run (POST ... dryRun: true) counts the new times and
 * the ones skipped because they overlap existing times, so the info line and the button always tell the truth.
 * Its data (the term's deadline, the last place) is loaded when it opens.
 * onAdded(result) runs after a successful save ({ created, skipped, dates, ... }).
 */
export default function AddOfficeHoursModal({ open, onClose, onAdded }) {
  const toast = useToast();
  const [ctx, setCtx] = useState(null); // { term, today, lastPlace } | null while loading
  const [ctxError, setCtxError] = useState('');
  const [form, setForm] = useState(emptyForm(null));
  const [preview, setPreview] = useState({ loading: false, data: null, error: '' });
  const [saving, setSaving] = useState(false);
  const [saveError, setSaveError] = useState('');
  const daysLabelId = useId();

  // load the term and the last place each time it opens, and start from a clean form
  useEffect(() => {
    if (!open) return undefined;
    const controller = new AbortController();
    setCtx(null);
    setCtxError('');
    setSaveError('');
    setPreview({ loading: false, data: null, error: '' });
    fetchOfficeHours('', controller.signal)
      .then((data) => {
        setCtx(data);
        setForm(emptyForm(data));
      })
      .catch((err) => {
        if (err?.name !== 'CanceledError') setCtxError(errorMessage(err));
      });
    return () => controller.abort();
  }, [open]);

  const closed = ctx && (!ctx.term || !ctx.term.advisingOpen);
  const until = form.until === 'date' ? form.untilDate : form.until;
  const body = {
    days: form.days,
    from: form.from,
    to: form.to,
    minutes: MEETING_MINUTES,
    startDate: form.startDate,
    until,
    place: form.place.trim(),
  };
  const ready = Boolean(ctx) && !closed && form.days.length > 0 && Boolean(until) && Boolean(form.startDate);
  const previewKey = JSON.stringify({ ...body, place: undefined });

  // live dry run, 300 ms after the last change
  useEffect(() => {
    if (!open || !ready) {
      setPreview({ loading: false, data: null, error: '' });
      return undefined;
    }
    const controller = new AbortController();
    setPreview((p) => ({ ...p, loading: true, error: '' }));
    const t = setTimeout(() => {
      addOfficeHours({ ...JSON.parse(previewKey), dryRun: true }, controller.signal)
        .then((data) => setPreview({ loading: false, data, error: '' }))
        .catch((err) => {
          if (err?.name !== 'CanceledError') setPreview({ loading: false, data: null, error: errorMessage(err) });
        });
    }, 300);
    return () => {
      clearTimeout(t);
      controller.abort();
    };
  }, [open, ready, previewKey]);

  const set = (field) => (value) => setForm((f) => ({ ...f, [field]: value }));
  const toggleDay = (d) => setForm((f) => ({ ...f, days: f.days.includes(d) ? f.days.filter((x) => x !== d) : [...f.days, d] }));

  const count = preview.data?.created ?? 0;
  const canSave = ready && !preview.loading && !preview.error && count > 0 && body.place.length > 0 && !saving;

  const save = async () => {
    setSaving(true);
    setSaveError('');
    try {
      const result = await addOfficeHours({ ...body, dryRun: false });
      toast(`${plural(result.created, 'time')} added`);
      onAdded(result);
    } catch (err) {
      setSaveError(errorMessage(err));
    } finally {
      setSaving(false);
    }
  };

  const deadline = ctx?.term?.advisingDeadline;
  const description = deadline
    ? `Times your students can book until advising closes on ${dayMonth(deadline)}.`
    : 'Times your students can book until advising closes.';

  return (
    <Modal
      open={open}
      onClose={onClose}
      title="Add Office Hours"
      description={description}
      width={600}
      className="ap-modal"
      footer={
        <>
          <Button variant="ghost" onClick={onClose}>
            Cancel
          </Button>
          <Button variant="primary" onClick={save} disabled={!canSave} loading={saving}>
            {count > 0 ? `Add ${plural(count, 'time')}` : 'Add times'}
          </Button>
        </>
      }
    >
      {ctxError && <Alert tone="danger" title="Could not load your office hours">{ctxError}</Alert>}
      {!ctx && !ctxError && <Spinner />}
      {closed && (
        <Alert tone="warning" title="Advising is closed">
          {ctx.term ? `Advising closed on ${dayMonth(ctx.term.advisingDeadline)}, so office hours can no longer be added.` : 'No current term is set yet.'}
        </Alert>
      )}

      {ctx && !closed && (
        <div className="ap-form">
          <div className="ot-field">
            <span id={daysLabelId}>Days</span>
            <div className="ap-days" role="group" aria-labelledby={daysLabelId}>
              {WEEK_DAYS.map((d) => (
                <button key={d.value} type="button" className="ap-day" aria-pressed={form.days.includes(d.value)} onClick={() => toggleDay(d.value)}>
                  {d.short}
                </button>
              ))}
            </div>
          </div>

          <div className="ot-grid ot-grid--3 ap-row">
            <Select label="From" options={FROM_OPTIONS} value={form.from} onChange={set('from')} menuHeight={220} />
            <Select label="To" options={TO_OPTIONS} value={form.to} onChange={set('to')} menuHeight={220} />
            <TextField label="Each meeting" value={`${MEETING_MINUTES} minutes`} disabled readOnly />
          </div>

          <div className={`ot-grid ${form.until === 'date' ? 'ot-grid--3' : 'ot-grid--2'} ap-row`}>
            <DateField label="Starting" value={form.startDate} onChange={set('startDate')} min={ctx.today} max={deadline} />
            <Select
              label="Until"
              value={form.until}
              onChange={set('until')}
              options={[
                { value: 'deadline', label: `Advising closes, ${dayMonth(deadline)}` },
                { value: 'week', label: 'One week' },
                { value: 'date', label: 'Pick a date' },
              ]}
            />
            {form.until === 'date' && (
              <DateField label="Last day" value={form.untilDate} onChange={set('untilDate')} min={form.startDate || ctx.today} max={deadline} />
            )}
          </div>

          <TextField label="Place or meeting link" value={form.place} onChange={(e) => set('place')(e.target.value)} placeholder="e.g. C7.203 or a Teams link" maxLength={200} error={count > 0 && !body.place ? "Enter a place or a meeting link" : undefined} />

          <PreviewLine form={form} until={until} preview={preview} />
          {saveError && <Alert tone="danger" title="Could not add office hours">{saveError}</Alert>}
        </div>
      )}
    </Modal>
  );
}

/** The live line under the form: what the dry run found, or what is still missing. */
function PreviewLine({ form, until, preview }) {
  let text;
  let tone = 'info';
  if (form.days.length === 0) text = 'Pick at least one day.';
  else if (!until) text = 'Pick the last day.';
  else if (preview.error) {
    text = preview.error;
    tone = 'danger';
  } else if (!preview.data) text = 'Counting the new times…';
  else {
    const { created, skipped, dates } = preview.data;
    // a long period names its first and last day instead of every day
    const where = dates.length > 4 ? `${dates.length} days, ${longDay(dates[0])} to ${longDay(dates.at(-1))}` : dayList(dates);
    const made = created > 0 ? `${plural(created, 'new time')} on ${where}.` : 'No new times in this period.';
    const skip =
      skipped === 0 ? '' : skipped === 1 ? ' 1 overlaps a time you already have, so it is skipped.' : ` ${skipped} overlap times you already have, so they are skipped.`;
    text = made + skip;
  }
  return (
    <div className={`ap-info ap-info--${tone}`} role="status" aria-live="polite" aria-busy={preview.loading || undefined}>
      <Icon name={tone === 'danger' ? 'alert' : 'info'} size={16} />
      <span>{text}</span>
    </div>
  );
}
