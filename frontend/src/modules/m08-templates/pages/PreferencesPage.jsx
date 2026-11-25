import { useEffect, useMemo, useState } from 'react';
import { Alert, Button, EmptyState, Icon, IconButton, PageHeader, Spinner, useToast } from '../../../components/ui';
import { errorMessage } from '../../../api/client';
import { DAYS, GUC_SLOTS } from '../../../constants/enums';
import { fetchMyPreferences, saveMyPreferences } from '../api';
import { shortDay } from '../schedule';
import { KIND, emptyPreferences, itemText, rankedKinds } from '../preferences';
import '../preferences.css';

const formatDate = (d) => new Date(d).toLocaleDateString('en-GB', { day: 'numeric', month: 'short', year: 'numeric' });
const formatDateTime = (d) =>
  new Date(d).toLocaleString('en-GB', { day: 'numeric', month: 'short', year: 'numeric', hour: '2-digit', minute: '2-digit' });
const daysLeft = (d) => Math.max(0, Math.ceil((new Date(d) - new Date()) / 86400000));

// Time ranges are picked from the GUC slot times, so they always line up with real classes
const TIMES = [...new Set(GUC_SLOTS.flatMap((s) => [s.start, s.end]))].sort();
const RANGE_DAYS = [{ value: 'Any', label: 'any day' }, ...DAYS.map((d) => ({ value: d, label: d }))];
const NOTE_MAX = 1000;

// "I would like ..." — each option finishes the sentence. Grouped by what it is about.
const OPTION_ROWS = [
  { label: 'A whole day', options: [['desiredDaysOff', 'no classes'], ['avoidedDays', 'fewer classes'], ['preferredDays', 'my classes']] },
  { label: 'Certain hours', options: [['avoidedTimeRanges', 'no classes'], ['preferredTimeRanges', 'my classes']] },
  { label: 'My group', options: [['preferredGroups', 'to be in group']] },
];
const PHRASE = Object.fromEntries(OPTION_ROWS.flatMap((r) => r.options));

// The title of a kind's row in the ranked list, in the same words as the options
const LIST_TITLE = {
  desiredDaysOff: 'No classes on',
  avoidedDays: 'Fewer classes on',
  preferredDays: 'My classes on',
  avoidedTimeRanges: 'No classes during',
  preferredTimeRanges: 'My classes during',
  preferredGroups: 'Group',
};

// The days a day kind can't take because another kind already has them (the backend refuses these too)
const CONFLICTS = {
  preferredDays: [['avoidedDays', 'fewer classes'], ['desiredDaysOff', 'no classes']],
  avoidedDays: [['preferredDays', 'my classes']],
  desiredDaysOff: [['preferredDays', 'my classes']],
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
const joinDays = (list) => (list.length < 2 ? list.join('') : `${list.slice(0, -1).join(', ')} and ${list[list.length - 1]}`);
const overlaps = (r, day, slot) => (r.day === 'Any' || r.day === day) && r.start < slot.end && slot.start < r.end;

/** A sketch of the week the list asks for (read from the draft only). Higher rules win: no classes > no hours > my hours > fewer > my day. */
function WeekSketch({ draft }) {
  const cell = (day, slot) => {
    if (draft.desiredDaysOff.includes(day)) return 'off';
    if (draft.avoidedTimeRanges.some((r) => overlaps(r, day, slot))) return 'free';
    if (draft.preferredTimeRanges.some((r) => overlaps(r, day, slot))) return 'hours';
    if (draft.avoidedDays.includes(day)) return 'fewer';
    if (draft.preferredDays.includes(day)) return 'day';
    return '';
  };
  return (
    <section className="pf-week" aria-labelledby="pf-week-title">
      <div className="pf-week__head">
        <h3 id="pf-week-title">How your list shapes the week</h3>
        <span>A sketch, not your timetable</span>
      </div>
      <div className="pf-week__grid" aria-hidden>
        <span />
        {DAYS.map((d) => (
          <span key={d} className={`pf-week__day${draft.desiredDaysOff.includes(d) ? ' pf-week__day--strong' : ''}`}>{shortDay(d)}</span>
        ))}
        {GUC_SLOTS.map((slot) => (
          <div key={slot.slot} className="pf-week__row">
            <span className="pf-week__time">{slot.start}</span>
            {DAYS.map((d) => {
              const kind = cell(d, slot);
              return <span key={d} className={`pf-week__cell${kind ? ` pf-week__cell--${kind}` : ''}`} />;
            })}
          </div>
        ))}
      </div>
      <ul className="pf-week__key">
        <li><span className="pf-week__swatch pf-week__cell--off" />no classes all day</li>
        <li><span className="pf-week__swatch pf-week__cell--free" />no classes then</li>
        <li><span className="pf-week__swatch pf-week__cell--hours" />my classes then</li>
        <li><span className="pf-week__swatch pf-week__cell--day" />my classes that day</li>
        <li><span className="pf-week__swatch pf-week__cell--fewer" />fewer classes that day</li>
      </ul>
    </section>
  );
}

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

  // The "I would like" form
  const [kind, setKind] = useState('desiredDaysOff');
  const [days, setDays] = useState([]);
  const [range, setRange] = useState({ day: 'Any', start: '08:15', end: '11:30' });
  const [group, setGroup] = useState('');
  const [dragging, setDragging] = useState(null);
  const [dragOver, setDragOver] = useState(null);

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
  /** Why a day can't be picked: { full, short } or null. */
  const dayBlocked = (day) => {
    if (draft[kind].includes(day)) return { full: 'Already in your list', short: 'in list' };
    const clash = CONFLICTS[kind]?.find(([other]) => draft[other].includes(day));
    return clash ? { full: `Already "${clash[1]}" in your list`, short: 'taken' } : null;
  };
  const toggleDay = (day) => setDays((cur) => (cur.includes(day) ? cur.filter((d) => d !== day) : [...cur, day]));

  const groupNumber = Number(group);
  const input = KIND[kind].input;
  const addProblem = (() => {
    if (input === 'days') return days.length ? '' : 'Pick at least one day';
    if (input === 'range') return draft[kind].some((r) => sameRange(r, range)) ? 'This time range is already in your list' : '';
    if (group === '') return 'Type a group number';
    if (!Number.isInteger(groupNumber) || groupNumber < 1) return 'A group number is a whole number from 1';
    return draft.preferredGroups.includes(groupNumber) ? `Group ${groupNumber} is already in your list` : '';
  })();

  // What the student is about to add, as a sentence
  const sentence =
    input === 'days'
      ? `${PHRASE[kind]} on ${joinDays(DAYS.filter((d) => days.includes(d)))}`
      : input === 'range'
        ? `${PHRASE[kind]} on ${range.day === 'Any' ? 'any day' : range.day} from ${range.start} to ${range.end}`
        : `${PHRASE[kind]} ${group}`;

  const add = () => {
    if (addProblem) return;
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
  const left = data && daysLeft(data.term.advisingDeadline);

  return (
    <>
      <PageHeader
        title="Scheduling preferences"
        subtitle={data && !open ? `The advising deadline (${deadline}) has passed, so your preferences can no longer be changed.` : undefined}
        actions={
          data && (
            <div className="pf-deadline">
              <span>{open ? 'Open until' : 'Closed on'}</span>
              <strong>{deadline}</strong>
              {open && <em>{left === 1 ? '1 day left' : `${left} days left`}</em>}
            </div>
          )
        }
      />

      {loadError && <Alert tone="danger" title="Could not load your preferences">{loadError}</Alert>}
      {!data && !loadError && <Spinner />}

      {data && (
        <div className={`pf-sheet${open ? '' : ' pf-sheet--closed'}`}>
          {open && (
            <div className="pf-left">
              <section className="pf-compose" aria-labelledby="pf-compose-title">
                <h2 id="pf-compose-title">I would like</h2>

                <div className="pf-options">
                  {OPTION_ROWS.map((row) => (
                    <div key={row.label} className="pf-options__row">
                      <span className="pf-options__label">{row.label}</span>
                      <div role="radiogroup" aria-label={row.label} className="pf-options__list">
                        {row.options.map(([key, label]) => (
                          <button
                            key={key}
                            type="button"
                            role="radio"
                            aria-checked={kind === key}
                            className="pf-option"
                            onClick={() => pickKind(key)}
                          >
                            {label}
                          </button>
                        ))}
                      </div>
                    </div>
                  ))}
                </div>

                {input === 'days' && (
                  <div className="pf-cont">
                    <span className="pf-cont__word">on</span>
                    <div className="pf-days" role="group" aria-label="Which day?">
                      {DAYS.map((day) => {
                        const blocked = dayBlocked(day);
                        const on = days.includes(day);
                        return (
                          <button
                            key={day}
                            type="button"
                            className="pf-day"
                            aria-pressed={on}
                            disabled={Boolean(blocked)}
                            title={blocked ? blocked.full : day}
                            onClick={() => toggleDay(day)}
                          >
                            <span className="pf-day__name">{shortDay(day)}</span>
                            {blocked && <small>{blocked.short}</small>}
                          </button>
                        );
                      })}
                    </div>
                  </div>
                )}

                {input === 'range' && (
                  <p className="pf-cont pf-cont--line">
                    <span className="pf-cont__word">on</span>
                    <select className="pf-inline" aria-label="Day" value={range.day} onChange={(e) => setRange((r) => ({ ...r, day: e.target.value }))}>
                      {RANGE_DAYS.map((d) => (
                        <option key={d.value} value={d.value}>{d.label}</option>
                      ))}
                    </select>
                    <span className="pf-cont__word">from</span>
                    <select
                      className="pf-inline"
                      aria-label="From"
                      value={range.start}
                      onChange={(e) => {
                        const start = e.target.value;
                        setRange((r) => ({ ...r, start, end: r.end > start ? r.end : TIMES[TIMES.indexOf(start) + 1] }));
                      }}
                    >
                      {TIMES.slice(0, -1).map((t) => (
                        <option key={t} value={t}>{t}</option>
                      ))}
                    </select>
                    <span className="pf-cont__word">to</span>
                    <select className="pf-inline" aria-label="To" value={range.end} onChange={(e) => setRange((r) => ({ ...r, end: e.target.value }))}>
                      {TIMES.filter((t) => t > range.start).map((t) => (
                        <option key={t} value={t}>{t}</option>
                      ))}
                    </select>
                  </p>
                )}

                {input === 'group' && (
                  <p className="pf-cont pf-cont--line">
                    <span className="pf-cont__word">number</span>
                    <input
                      className="pf-inline pf-inline--number"
                      aria-label="Group number"
                      type="number"
                      min={1}
                      step={1}
                      placeholder="3"
                      value={group}
                      onChange={(e) => setGroup(e.target.value)}
                      onKeyDown={(e) => e.key === 'Enter' && add()}
                    />
                  </p>
                )}

                <div className="pf-compose__foot">
                  <span className="pf-sentence" aria-live="polite">
                    {addProblem || (
                      <>
                        I would like <strong>{sentence}</strong>.
                      </>
                    )}
                  </span>
                  <Button variant="primary" onClick={add} disabled={Boolean(addProblem)}>
                    Add to my list
                  </Button>
                </div>
              </section>

              <WeekSketch draft={draft} />
            </div>
          )}

          <section className="pf-right" aria-labelledby="pf-list-title">
            <div className="pf-list__head">
              <div className="pf-list__titles">
                <h2 id="pf-list-title">My ranked list</h2>
                {data.preferences?.updatedAt && <span>Updated {formatDateTime(data.preferences.updatedAt)}</span>}
              </div>
              {open && ranked.length > 0 && <p>Most important first. Drag a row or use the arrows.</p>}
            </div>

            {ranked.length === 0 ? (
              <EmptyState
                icon="sliders"
                title={open ? 'No preferences yet' : 'No preferences submitted'}
                description={open ? 'Add what matters most first. You can reorder anything later.' : undefined}
              />
            ) : (
              <ol className="pf-rail" aria-label="Preferences, most important first">
                {ranked.map((key, i) => (
                  <li
                    key={key}
                    className={`pf-rail__item${dragOver === key && dragging !== key ? ' is-over' : ''}${dragging === key ? ' is-dragging' : ''}`}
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
                    <span className={`pf-rail__num${i === 0 ? ' pf-rail__num--first' : ''}`}>{i + 1}</span>
                    <span className="pf-rail__body">
                      <span className="pf-rail__title">{LIST_TITLE[key]}</span>
                      <span className="pf-rail__items">
                        {draft[key].map((item, idx) => (
                          <span key={itemText(key, item)} className="pf-rail__value">
                            {itemText(key, item)}
                            {open && (
                              <button type="button" aria-label={`Remove ${itemText(key, item)}`} onClick={() => removeItem(key, idx)}>
                                <Icon name="x" size={12} />
                              </button>
                            )}
                          </span>
                        ))}
                      </span>
                    </span>
                    {open && (
                      <span className="pf-rail__move">
                        <IconButton icon="chevDown" label="Move up" style={{ transform: 'rotate(180deg)' }} disabled={i === 0} onClick={() => moveTo(key, i - 1)} />
                        <IconButton icon="chevDown" label="Move down" disabled={i === ranked.length - 1} onClick={() => moveTo(key, i + 1)} />
                      </span>
                    )}
                  </li>
                ))}
              </ol>
            )}

            {open ? (
              <div className="pf-note">
                <label htmlFor="pref-note">
                  Note to your advisor <span>optional</span>
                </label>
                <textarea
                  id="pref-note"
                  rows={3}
                  maxLength={NOTE_MAX}
                  value={draft.note}
                  onChange={(e) => setDraft((d) => ({ ...d, note: e.target.value }))}
                  placeholder="Anything your advisor should know, e.g. you work on Thursday afternoons."
                />
                <span className="pf-note__count">
                  {draft.note.length}/{NOTE_MAX}
                </span>
              </div>
            ) : (
              draft.note && (
                <div className="pf-note pf-note--read">
                  <span className="pf-note__label">Note to your advisor</span>
                  <p>{draft.note}</p>
                </div>
              )
            )}

            {saveError && <Alert tone="danger" title="Could not save your preferences">{saveError}</Alert>}

            {open && (
              <div className="pf-save">
                {dirty && <span className="pf-save__dirty">Unsaved changes</span>}
                <Button variant="primary" icon="check" onClick={save} loading={saving} disabled={!dirty || saving}>
                  Save preferences
                </Button>
              </div>
            )}
          </section>

          {!open && <WeekSketch draft={draft} />}
        </div>
      )}
    </>
  );
}
