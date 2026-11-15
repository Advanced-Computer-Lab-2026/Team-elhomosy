import { useEffect, useMemo, useState } from 'react';
import { Alert, Button, Card, CardHeader, EmptyState, Icon, IconButton, PageHeader, Select, Spinner, Tag, TextField, useToast } from '../../../components/ui';
import { errorMessage } from '../../../api/client';
import { DAYS, GUC_SLOTS } from '../../../constants/enums';
import { fetchMyPreferences, saveMyPreferences } from '../api';
import { shortDay } from '../schedule';
import { KIND, KIND_TITLE, PREFERENCE_KINDS, emptyPreferences, itemText, rankedKinds } from '../preferences';

const formatDate = (d) => new Date(d).toLocaleDateString('en-GB', { day: 'numeric', month: 'short', year: 'numeric' });
const formatDateTime = (d) =>
  new Date(d).toLocaleString('en-GB', { day: 'numeric', month: 'short', year: 'numeric', hour: '2-digit', minute: '2-digit' });

// Time ranges are picked from the GUC slot times, so they always line up with real classes
const TIMES = [...new Set(GUC_SLOTS.flatMap((s) => [s.start, s.end]))].sort();
const RANGE_DAYS = [{ value: 'Any', label: 'Any day' }, ...DAYS];
const NOTE_MAX = 1000;

// The days a day kind can't take because another kind already has them (the backend refuses these too)
const CONFLICTS = {
  preferredDays: [['avoidedDays', 'an avoided day'], ['desiredDaysOff', 'a day off']],
  avoidedDays: [['preferredDays', 'a preferred day']],
  desiredDaysOff: [['preferredDays', 'a preferred day']],
};

/** Saved preferences -> the editable draft (priorityOrder kept as the ranked filled kinds). */
const toDraft = (p) => {
  const d = { ...emptyPreferences(), ...(p ?? {}) };
  return { ...d, priorityOrder: rankedKinds(d) };
};
const sameRange = (a, b) => a.day === b.day && a.start === b.start && a.end === b.end;
const bodyOf = (d) => {
  const { updatedAt: _ignored, ...rest } = d;
  return { ...rest, priorityOrder: rankedKinds(d) };
};

/**
 * Scheduling preferences (Module 8, req 57, advising students): what the student would like their timetable to look
 * like (days off, days and times to prefer or avoid, groups), ranked by importance, plus a note to their advisor.
 * Editable until the term's advising deadline (checked again by the backend), read-only after it.
 * Preferences are wishes: the advisor still follows every scheduling rule when building the timetable.
 */
export default function PreferencesPage() {
  const toast = useToast();
  const [data, setData] = useState(null); // { term, open, preferences }
  const [loadError, setLoadError] = useState('');
  const [draft, setDraft] = useState(emptyPreferences);
  const [saving, setSaving] = useState(false);
  const [saveError, setSaveError] = useState('');

  // The "Add a preference" form
  const [kind, setKind] = useState('desiredDaysOff');
  const [days, setDays] = useState([]);
  const [range, setRange] = useState({ day: 'Any', start: '08:15', end: '11:30' });
  const [group, setGroup] = useState('');
  const [dragging, setDragging] = useState(null);
  const [dragOver, setDragOver] = useState(null);
  const [noteFocus, setNoteFocus] = useState(false);

  useEffect(() => {
    fetchMyPreferences()
      .then((res) => {
        setData(res);
        setDraft(toDraft(res.preferences));
      })
      .catch((err) => setLoadError(errorMessage(err)));
  }, []);

  const open = data?.open;
  const ranked = rankedKinds(draft);
  const dirty = useMemo(() => data && JSON.stringify(bodyOf(draft)) !== JSON.stringify(bodyOf(toDraft(data.preferences))), [data, draft]);

  // ---- the add form
  const pickKind = (key) => {
    setKind(key);
    setDays([]);
  };
  const dayBlocked = (day) => {
    if (draft[kind].includes(day)) return 'Already in your list';
    const clash = CONFLICTS[kind]?.find(([other]) => draft[other].includes(day));
    return clash ? `Already ${clash[1]}` : '';
  };
  const toggleDay = (day) => setDays((cur) => (cur.includes(day) ? cur.filter((d) => d !== day) : [...cur, day]));

  const groupNumber = Number(group);
  const addProblem = (() => {
    const input = KIND[kind].input;
    if (input === 'days') return days.length ? '' : 'Pick at least one day';
    if (input === 'range') return draft[kind].some((r) => sameRange(r, range)) ? 'This time range is already in your list' : '';
    if (group === '') return 'Type a group number';
    if (!Number.isInteger(groupNumber) || groupNumber < 1) return 'A group number is a whole number from 1';
    return draft.preferredGroups.includes(groupNumber) ? `Group ${groupNumber} is already in your list` : '';
  })();

  const add = () => {
    if (addProblem) return;
    const input = KIND[kind].input;
    setDraft((d) => {
      const items =
        input === 'days'
          ? DAYS.filter((day) => d[kind].includes(day) || days.includes(day))
          : input === 'range'
            ? [...d[kind], { ...range }]
            : [...d[kind], groupNumber].sort((a, b) => a - b);
      const next = { ...d, [kind]: items };
      return { ...next, priorityOrder: rankedKinds(next) };
    });
    setDays([]);
    setGroup('');
    setSaveError('');
  };

  // ---- the ranked list
  const removeItem = (key, index) =>
    setDraft((d) => {
      const next = { ...d, [key]: d[key].filter((_, i) => i !== index) };
      return { ...next, priorityOrder: rankedKinds(next) };
    });
  const moveTo = (key, target) =>
    setDraft((d) => {
      const order = rankedKinds(d).filter((k) => k !== key);
      order.splice(target, 0, key);
      return { ...d, priorityOrder: order };
    });
  const onDrop = (target) => {
    if (dragging && dragging !== target) moveTo(dragging, ranked.indexOf(target));
    setDragging(null);
    setDragOver(null);
  };

  const save = async () => {
    setSaving(true);
    setSaveError('');
    try {
      const res = await saveMyPreferences(bodyOf(draft));
      setData(res);
      setDraft(toDraft(res.preferences));
      toast('Preferences saved');
    } catch (err) {
      setSaveError(errorMessage(err));
    } finally {
      setSaving(false);
    }
  };

  const deadline = data && formatDate(data.term.advisingDeadline);

  return (
    <>
      <PageHeader
        title="Scheduling preferences"
        subtitle={
          !data
            ? 'Tell your advisor how you would like your timetable.'
            : open
              ? `Editable until the advising deadline, ${deadline}. Preferences are wishes, not guarantees.`
              : `The advising deadline (${deadline}) has passed, so your preferences can no longer be changed.`
        }
      />

      {loadError && <Alert tone="danger" title="Could not load your preferences">{loadError}</Alert>}
      {!data && !loadError && <Spinner />}

      {data && (
        <div className={open ? 'ot-grid ot-grid--2' : 'ot-col'} style={{ gap: 'var(--space-4)', alignItems: 'start' }}>
          {open && (
            <Card>
              <CardHeader title="Add a preference" icon="plus" />

              <div className="ot-grid ot-grid--3" role="radiogroup" aria-label="Preference type">
                {PREFERENCE_KINDS.map((k) => (
                  <button
                    key={k.key}
                    type="button"
                    role="radio"
                    aria-checked={kind === k.key}
                    className={`ot-listitem ot-listitem--bordered${kind === k.key ? ' ot-listitem--selected' : ''}`}
                    style={{ cursor: 'pointer', alignItems: 'flex-start' }}
                    onClick={() => pickKind(k.key)}
                  >
                    <span className="ot-listitem__body">
                      <span className="ot-listitem__title">{k.label}</span>
                      <span className="ot-listitem__sub">{k.hint}</span>
                    </span>
                  </button>
                ))}
              </div>

              {KIND[kind].input === 'days' && (
                <div className="ot-field">
                  <span>Which day?</span>
                  <div className="ot-row" style={{ gap: 'var(--space-2)' }}>
                    {DAYS.map((day) => {
                      const blocked = dayBlocked(day);
                      const on = days.includes(day);
                      return (
                        <button
                          key={day}
                          type="button"
                          className={`ot-chip${on ? ' ot-chip--active' : ''}`}
                          style={{ borderStyle: on ? undefined : 'solid', padding: '0 12px', opacity: blocked ? 0.45 : 1, cursor: blocked ? 'not-allowed' : 'pointer' }}
                          aria-pressed={on}
                          disabled={Boolean(blocked)}
                          title={blocked || day}
                          onClick={() => toggleDay(day)}
                        >
                          {shortDay(day)}
                        </button>
                      );
                    })}
                  </div>
                </div>
              )}

              {KIND[kind].input === 'range' && (
                <div className="ot-row" style={{ alignItems: 'flex-start' }}>
                  <Select label="Day" options={RANGE_DAYS} value={range.day} onChange={(day) => setRange((r) => ({ ...r, day }))} />
                  <Select
                    label="From"
                    options={TIMES.slice(0, -1)}
                    value={range.start}
                    onChange={(start) => setRange((r) => ({ ...r, start, end: r.end > start ? r.end : TIMES[TIMES.indexOf(start) + 1] }))}
                  />
                  <Select label="To" options={TIMES.filter((t) => t > range.start)} value={range.end} onChange={(end) => setRange((r) => ({ ...r, end }))} />
                </div>
              )}

              {KIND[kind].input === 'group' && (
                <TextField
                  label="Group number"
                  type="number"
                  min={1}
                  step={1}
                  placeholder="e.g. 3"
                  value={group}
                  onChange={(e) => setGroup(e.target.value)}
                  onKeyDown={(e) => e.key === 'Enter' && add()}
                />
              )}

              <div className="ot-row" style={{ justifyContent: 'space-between' }}>
                <span className="ot-muted" style={{ fontSize: 12 }} aria-live="polite">
                  {addProblem}
                </span>
                <Button icon="plus" onClick={add} disabled={Boolean(addProblem)}>
                  Add to list
                </Button>
              </div>
            </Card>
          )}

          <Card>
            <CardHeader
              title="My ranked preferences"
              icon="sliders"
              action={
                data.preferences?.updatedAt && (
                  <span className="ot-muted" style={{ fontSize: 12 }}>
                    Updated {formatDateTime(data.preferences.updatedAt)}
                  </span>
                )
              }
            />

            {ranked.length === 0 ? (
              <EmptyState
                icon="sliders"
                title={open ? 'No preferences yet' : 'No preferences submitted'}
                description={open ? 'Add a day off, a time to avoid or a group you would like. Put the most important one first.' : undefined}
              />
            ) : (
              <>
                {open && <span className="ot-muted" style={{ fontSize: 12 }}>Most important first. Drag a row or use the arrows to reorder.</span>}
                <ol className="ot-col" style={{ gap: 'var(--space-2)', listStyle: 'none', margin: 0, padding: 0 }} aria-label="Preferences, most important first">
                  {ranked.map((key, i) => (
                    <li
                      key={key}
                      className={`ot-listitem ot-listitem--bordered${dragOver === key && dragging !== key ? ' ot-listitem--selected' : ''}`}
                      style={{ opacity: dragging === key ? 0.5 : 1 }}
                      draggable={open}
                      onDragStart={() => setDragging(key)}
                      onDragEnd={() => {
                        setDragging(null);
                        setDragOver(null);
                      }}
                      onDragOver={(e) => {
                        if (!dragging) return;
                        e.preventDefault();
                        setDragOver(key);
                      }}
                      onDrop={() => onDrop(key)}
                    >
                      {open && (
                        <span className="ot-listitem__grip" style={{ cursor: 'grab' }} aria-hidden>
                          <Icon name="grip" size={16} />
                        </span>
                      )}
                      <span className={`ot-listitem__rank${i === 0 ? ' ot-listitem__rank--first' : ''}`}>{i + 1}</span>
                      <span className="ot-listitem__body">
                        <span className="ot-listitem__title">{KIND_TITLE[key]}</span>
                        <span className="ot-row" style={{ gap: 6 }}>
                          {draft[key].map((item, idx) => (
                            <Tag key={itemText(key, item)} onRemove={open ? () => removeItem(key, idx) : undefined}>
                              {itemText(key, item)}
                            </Tag>
                          ))}
                        </span>
                      </span>
                      {open && (
                        <span className="ot-row" style={{ gap: 2, flexWrap: 'nowrap' }}>
                          <IconButton icon="chevDown" label="Move up" style={{ transform: 'rotate(180deg)' }} disabled={i === 0} onClick={() => moveTo(key, i - 1)} />
                          <IconButton icon="chevDown" label="Move down" disabled={i === ranked.length - 1} onClick={() => moveTo(key, i + 1)} />
                        </span>
                      )}
                    </li>
                  ))}
                </ol>
              </>
            )}

            {open ? (
              <div className="ot-field">
                <label htmlFor="pref-note">Note to advisor (optional)</label>
                <textarea
                  id="pref-note"
                  rows={3}
                  maxLength={NOTE_MAX}
                  onFocus={() => setNoteFocus(true)}
                  onBlur={() => setNoteFocus(false)}
                  value={draft.note}
                  onChange={(e) => setDraft((d) => ({ ...d, note: e.target.value }))}
                  onFocus={() => setNoteFocus(true)}
                  onBlur={() => setNoteFocus(false)}
                  placeholder="Anything your advisor should know, e.g. you work on Thursday afternoons."
                  style={{
                    resize: 'vertical',
                    padding: '10px 12px',
                    border: `1px solid ${noteFocus ? 'var(--primary)' : 'var(--border)'}`,
                    boxShadow: noteFocus ? '0 0 0 3px var(--accent-soft)' : 'none',
                    outline: 'none',
                    borderRadius: 'var(--radius-control)',
                    background: 'var(--surface)',
                    color: 'var(--text)',
                    font: '400 14px/1.45 var(--font-sans)',
                  }}
                />
                <span className="ot-field__hint" style={{ alignSelf: 'flex-end', fontWeight: 400 }}>
                  {draft.note.length}/{NOTE_MAX}
                </span>
              </div>
            ) : (
              draft.note && (
                <div className="ot-col" style={{ gap: 4 }}>
                  <span className="ot-muted" style={{ fontSize: 12, fontWeight: 600 }}>Note to advisor</span>
                  <span style={{ fontSize: 14, whiteSpace: 'pre-wrap' }}>{draft.note}</span>
                </div>
              )
            )}

            {saveError && <Alert tone="danger" title="Could not save your preferences">{saveError}</Alert>}

            {open && (
              <div className="ot-row" style={{ justifyContent: 'flex-end' }}>
                {dirty && <span className="ot-muted" style={{ fontSize: 12 }}>Unsaved changes</span>}
                <Button variant="primary" icon="check" onClick={save} loading={saving} disabled={!dirty || saving}>
                  Save preferences
                </Button>
              </div>
            )}
          </Card>
        </div>
      )}
    </>
  );
}
