import { useEffect, useMemo, useState } from 'react';
import { Alert, Button, EmptyState, Icon, IconButton, PageHeader, Spinner, useToast } from '../../../components/ui';
import { errorMessage } from '../../../api/client';
import { DAYS, GUC_SLOTS } from '../../../constants/enums';
import { fetchMyPreferences, saveMyPreferences } from '../api';
import { shortDay } from '../schedule';
import { KIND, KIND_TITLE, emptyPreferences, itemText, rankedKinds } from '../preferences';
import InlinePicker from '../components/InlinePicker';
import { assistTarget } from '../../../assistant/driver/assistId';
import useAssistDirty from '../../../assistant/driver/useAssistDirty';
import useAssistFill from '../../../assistant/driver/fill';
import useAssistEvents from '../../../assistant/driver/events';
import SuggestedTag from '../../../assistant/driver/SuggestedTag';
import '../preferences.css';

const formatDate = (d) => new Date(d).toLocaleDateString('en-GB', { day: 'numeric', month: 'short', year: 'numeric' , timeZone: 'Africa/Cairo' });
const formatDateTime = (d) =>
  new Date(d).toLocaleString('en-GB', { day: 'numeric', month: 'short', year: 'numeric', hour: '2-digit', minute: '2-digit' , timeZone: 'Africa/Cairo' });

// Time ranges are picked as GUC slots (GUC_SLOTS): From slot -> To slot, saved as the From slot's start time and the
// To slot's end time (the same data as before). The menus show each slot's time as a muted hint.
const RANGE_DAYS = [{ value: 'Any', label: 'Any day' }, ...DAYS.map((d) => ({ value: d, label: d }))];
const SLOT_OPTIONS = GUC_SLOTS.map((s) => ({ value: s.slot, label: `Slot ${s.slot}`, hint: `${s.start}–${s.end}` }));
const slotOf = (n) => GUC_SLOTS.find((s) => s.slot === Number(n));
const NOTE_MAX = 1000;

// Req 57's six preference types in three labelled rows, named exactly as in the advisor's view (KIND_TITLE in
// preferences.js, which the advisor's "<student>'s preferences" pop-up uses too). One selection across all rows.
const TYPE_ROWS = [
  { label: 'Days', keys: ['desiredDaysOff', 'preferredDays', 'avoidedDays'] },
  { label: 'Times', keys: ['preferredTimeRanges', 'avoidedTimeRanges'] },
  { label: 'Groups', keys: ['preferredGroups'] },
];

// The days a day type can't take because another type already has them (the backend refuses these too)
const CONFLICTS = {
  preferredDays: ['avoidedDays', 'desiredDaysOff'],
  avoidedDays: ['preferredDays'],
  desiredDaysOff: ['preferredDays'],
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
const overlaps = (r, day, slot) => (r.day === 'Any' || r.day === day) && r.start < slot.end && slot.start < r.end;

/** A sketch of the week the list asks for (read from the draft only). Higher rules win: Days off > Avoided times > Preferred times > Avoided days > Preferred days. */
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
      {/* like every other week on the site (WeekGrid): days down the side, the five GUC slots across */}
      <div className="pf-week__grid" aria-hidden>
        <span />
        {GUC_SLOTS.map((slot) => (
          <span key={slot.slot} className="pf-week__time">
            {slot.start}
          </span>
        ))}
        {DAYS.map((d) => (
          <div key={d} className="pf-week__row">
            <span className={`pf-week__day${draft.desiredDaysOff.includes(d) ? ' pf-week__day--strong' : ''}`}>{shortDay(d)}</span>
            {GUC_SLOTS.map((slot) => {
              const kind = cell(d, slot);
              return <span key={slot.slot} className={`pf-week__cell${kind ? ` pf-week__cell--${kind}` : ''}`} />;
            })}
          </div>
        ))}
      </div>
      <ul className="pf-week__key">
        <li><span className="pf-week__swatch pf-week__cell--off" />{KIND_TITLE.desiredDaysOff}</li>
        <li><span className="pf-week__swatch pf-week__cell--free" />{KIND_TITLE.avoidedTimeRanges}</li>
        <li><span className="pf-week__swatch pf-week__cell--hours" />{KIND_TITLE.preferredTimeRanges}</li>
        <li><span className="pf-week__swatch pf-week__cell--day" />{KIND_TITLE.preferredDays}</li>
        <li><span className="pf-week__swatch pf-week__cell--fewer" />{KIND_TITLE.avoidedDays}</li>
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

  // The "Add a preference" form: no type is chosen until the student clicks one
  const [kind, setKind] = useState(null);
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

  // Hey Slotify, "watch it fill it in" (frontend/src/assistant/targets.md): what it put into the DRAFT ({ kind | 'note': value })
  // until saved or reset. A fill never saves: saving happens only through the assistant's confirm-by-yes, or Save here.
  const [suggested, setSuggested] = useState({});
  const fillKey = (key) => (value) => {
    setDraft((d) => (key === 'note' ? { ...d, note: value } : { ...d, [key]: value, priorityOrder: rankedKinds({ ...d, [key]: value }) }));
    setSuggested((s) => ({ ...s, [key]: value }));
  };
  const ready = Boolean(data && open);
  useAssistFill('pref.desireddaysoff', ready ? fillKey('desiredDaysOff') : null);
  useAssistFill('pref.avoideddays', ready ? fillKey('avoidedDays') : null);
  useAssistFill('pref.preferreddays', ready ? fillKey('preferredDays') : null);
  useAssistFill('pref.avoidedtimeranges', ready ? fillKey('avoidedTimeRanges') : null);
  useAssistFill('pref.preferredtimeranges', ready ? fillKey('preferredTimeRanges') : null);
  useAssistFill('pref.preferredgroups', ready ? fillKey('preferredGroups') : null);
  useAssistFill('pref.note', ready ? fillKey('note') : null);
  // marked "Suggested by Hey Slotify" while the filled value is not saved yet (any save, here or by confirm, clears it)
  const isSuggested = (key) => Boolean(data) && Object.hasOwn(suggested, key) && JSON.stringify(toDraft(data.preferences)[key] ?? '') !== JSON.stringify(suggested[key] ?? '');
  // the user's OWN unsaved edits = the draft differs from saved + what the assistant filled
  const assistOnly = useMemo(() => data && JSON.stringify(bodyOf(draft)) === JSON.stringify(bodyOf({ ...toDraft(data.preferences), ...suggested })), [data, draft, suggested]);
  useAssistDirty(dirty && !assistOnly); // unsaved changes of the user's own: Hey Slotify never navigates away or fills by itself
  useAssistEvents({
    // saved by confirm-by-yes: show the saved preferences (this clears the suggestions)
    onRefresh: () =>
      fetchMyPreferences()
        .then((res) => {
          setData(res);
          setDraft(toDraft(res.preferences));
          setSuggested({});
        })
        .catch((err) => setLoadError(errorMessage(err))),
    // cancelled / refused: each filled value the user did not change goes back to the saved one
    onReset: () => {
      if (!data) return;
      const saved = toDraft(data.preferences);
      setDraft((d) => {
        const next = { ...d };
        for (const [key, value] of Object.entries(suggested)) if (JSON.stringify(d[key]) === JSON.stringify(value)) next[key] = saved[key];
        return { ...next, priorityOrder: rankedKinds(next) };
      });
      setSuggested({});
    },
  });

  // ---- the add form
  const pickKind = (key) => {
    setKind(key);
    setDays([]);
  };
  const input = kind ? KIND[kind].input : null; // 'days' | 'range' | 'group', or null before a type is chosen
  // the range being composed, as slot numbers (it is always on slot boundaries; default Slot 1 -> Slot 2)
  const fromSlot = (GUC_SLOTS.find((s) => s.start === range.start) ?? GUC_SLOTS[0]).slot;
  const toSlot = (GUC_SLOTS.find((s) => s.end === range.end) ?? GUC_SLOTS.at(-1)).slot;
  /** Why a day can't be picked: { full, short } or null. */
  const dayBlocked = (day) => {
    if (input !== 'days') return null;
    if (draft[kind].includes(day)) return { full: 'Already in your list', short: 'in list' };
    const clash = CONFLICTS[kind]?.find((other) => draft[other].includes(day));
    return clash ? { full: `Already in ${KIND_TITLE[clash]}`, short: 'taken' } : null;
  };
  const toggleDay = (day) => setDays((cur) => (cur.includes(day) ? cur.filter((d) => d !== day) : [...cur, day]));

  // Preferred groups: a dropdown of the student's study groups this term, labelled as everywhere else ("7DMET1");
  // the preference still stores the group number
  const groupLabels = useMemo(() => Object.fromEntries((data?.groups ?? []).map((g) => [g.groupNumber, g.label])), [data]);
  const groupOptions = (data?.groups ?? [])
    .filter((g) => !draft.preferredGroups.includes(g.groupNumber))
    .map((g) => ({ value: g.groupNumber, label: g.label }));
  const groupNumber = Number(group || groupOptions[0]?.value || 0);
  const addProblem = (() => {
    if (!input) return 'Choose a preference type';
    if (input === 'days') return days.length ? '' : 'Pick at least one day';
    if (input === 'range') return draft[kind].some((r) => sameRange(r, range)) ? 'This time range is already in your list' : '';
    if (!data?.groups?.length) return 'Your semester has no study groups this term';
    if (!groupOptions.length) return 'Every group of your semester is already in your list';
    return draft.preferredGroups.includes(groupNumber) ? `${groupLabels[groupNumber] ?? `Group ${groupNumber}`} is already in your list` : '';
  })();

  // What the student is about to add, in the list's (and the advisor's) words: "Days off — Sunday, Monday"
  const preview = !input
    ? ''
    : `${KIND_TITLE[kind]} — ${
        input === 'days'
          ? DAYS.filter((d) => days.includes(d)).map((d) => itemText(kind, d)).join(', ')
          : input === 'range'
            ? itemText(kind, range)
            : itemText(kind, groupNumber, groupLabels)
      }`;
  // one picker layer: visible when it is the active one, otherwise hidden (keeps its space) and inert
  const shownLayer = input ?? 'none';
  const layer = (key) => ({
    className: `pf-picker__layer${shownLayer === key ? '' : ' is-hidden'}`,
    inert: shownLayer !== key,
    'aria-hidden': shownLayer === key ? undefined : true,
  });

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

  return (
    <>
      {/* just the title: the deadline is on the card (next to "My ranked list"), like Swap groups' tabs row */}
      <PageHeader title="Scheduling Preferences" />

      {/* loading / could not load: the same full-height sheet, its content centred (never a shorter page) */}
      {!data && (
        <div className="pf-sheet pf-sheet--wait">
          {loadError ? <Alert tone="danger" title="Could not load your preferences">{loadError}</Alert> : <Spinner />}
        </div>
      )}

      {data && (
        <div className={`pf-sheet${open ? '' : ' pf-sheet--closed'}${!open && ranked.length === 0 ? ' pf-sheet--solo' : ''}`}>
          {open && (
            <div className="pf-left">
              <section className="pf-compose" aria-labelledby="pf-compose-title">
                <h2 id="pf-compose-title">Add a preference</h2>

                <div role="radiogroup" aria-label="Preference type" className="pf-types">
                  {TYPE_ROWS.map((row) => (
                    <div key={row.label} role="group" aria-label={row.label} className="pf-types__row">
                      <span className="pf-types__label" aria-hidden="true">
                        {row.label}
                      </span>
                      <div className="pf-types__list">
                        {row.keys.map((key) => (
                          <button key={key} type="button" role="radio" aria-checked={kind === key} className="pf-option" onClick={() => pickKind(key)}>
                            {KIND_TITLE[key]}
                          </button>
                        ))}
                      </div>
                    </div>
                  ))}
                </div>

                {/* the picker for the chosen type: only the visible one takes space, so a dropdown leaves no gap under it */}
                <div className="pf-picker">
                  <div {...layer('none')}>
                    <p className="pf-picker__hint">Choose a preference type</p>
                  </div>

                  <div {...layer('days')}>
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

                  {/* the same dropdown as the Schedule templates page (InlinePicker): Day · From slot · To slot */}
                  <div {...layer('range')}>
                    <InlinePicker label="Day" value={range.day} options={RANGE_DAYS} onChange={(day) => setRange((r) => ({ ...r, day }))} />
                    <InlinePicker
                      label="From"
                      value={fromSlot}
                      options={SLOT_OPTIONS}
                      onChange={(n) => {
                        const from = slotOf(n);
                        // To can't be before From: it moves to From when From passes it
                        setRange((r) => ({ ...r, start: from.start, end: toSlot >= from.slot ? r.end : from.end }));
                      }}
                    />
                    <InlinePicker
                      label="To"
                      value={toSlot}
                      options={SLOT_OPTIONS.filter((o) => o.value >= fromSlot)}
                      onChange={(n) => setRange((r) => ({ ...r, end: slotOf(n).end }))}
                    />
                  </div>

                  {/* the same dropdown as Day / From / To, with the study-group labels ("7DMET1") */}
                  <div {...layer('group')}>
                    {groupOptions.length > 0 && (
                      <InlinePicker label="Group" value={groupNumber} options={groupOptions} onChange={(n) => setGroup(String(n))} />
                    )}
                  </div>
                </div>

                <div className="pf-compose__foot">
                  <span className="pf-preview" aria-live="polite">
                    {input === null ? '' : addProblem || (
                      <>
                        Adds <strong>{preview}</strong>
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
                {/* the advising deadline, on the card: "Open until 11 Dec 2026" / "Closed on 11 Dec 2026" */}
                <p className={`pf-deadline${open ? '' : ' is-closed'}`} {...assistTarget('pref.deadline')}>
                  {open ? (
                    <>
                      Open until <b>{deadline}</b>
                    </>
                  ) : (
                    <>
                      <Icon name="lock" size={13} aria-hidden="true" /> Closed on <b>{deadline}</b>
                    </>
                  )}
                </p>
              </div>
              {data.preferences?.updatedAt && <span className="pf-list__updated">Updated {formatDateTime(data.preferences.updatedAt)}</span>}
              {open && ranked.length > 0 && <p>Most important first. Drag a row or use the arrows.</p>}
            </div>

            {ranked.length === 0 ? (
              <EmptyState
                icon="sliders"
                title={open ? 'No preferences yet' : 'No preferences submitted'}
                description={open ? 'Add what matters most first. You can reorder anything later.' : 'You did not submit preferences before the deadline. Your advisor can still build your schedule without them.'}
              />
            ) : (
              <ol className="pf-rail" aria-label="Preferences, most important first">
                {ranked.map((key, i) => (
                  <li
                    key={key}
                    {...assistTarget('pref', key)}
                    className={`pf-rail__item${dragOver === key && dragging !== key ? ' is-over' : ''}${dragging === key ? ' is-dragging' : ''}${isSuggested(key) ? ' hs-suggested' : ''}`}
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
                      <span className="pf-rail__title">{KIND_TITLE[key]}{isSuggested(key) && <SuggestedTag />}</span>
                      <span className="pf-rail__items">
                        {draft[key].map((item, idx) => (
                          <span key={itemText(key, item, groupLabels)} className="pf-rail__value">
                            {itemText(key, item, groupLabels)}
                            {open && (
                              <button type="button" aria-label={`Remove ${itemText(key, item, groupLabels)}`} onClick={() => removeItem(key, idx)}>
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
              <div className={`pf-note${isSuggested('note') ? ' hs-suggested' : ''}`} {...assistTarget('pref.note')}>
                <label htmlFor="pref-note">
                  Note to your advisor
                  {isSuggested('note') && <SuggestedTag />}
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
                <div className="pf-note pf-note--read" {...assistTarget('pref.note')}>
                  <span className="pf-note__label">Note to your advisor</span>
                  <p>{draft.note}</p>
                </div>
              )
            )}

            {saveError && <Alert tone="danger" title="Could not save your preferences">{saveError}</Alert>}

            {open && (
              <div className="pf-save">
                {dirty && <span className="pf-save__dirty">Unsaved changes</span>}
                <Button variant="primary" icon="check" onClick={save} loading={saving} disabled={!dirty || saving} {...assistTarget('pref.save')}>
                  Save preferences
                </Button>
              </div>
            )}
          </section>

          {!open && ranked.length > 0 && <WeekSketch draft={draft} />}
        </div>
      )}
    </>
  );
}
