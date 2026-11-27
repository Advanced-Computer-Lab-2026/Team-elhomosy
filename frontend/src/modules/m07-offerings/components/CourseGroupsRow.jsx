import { useCallback, useEffect, useRef, useState } from 'react';
import { Icon, Spinner, useToast } from '../../../components/ui';
import { errorMessage } from '../../../api/client';
import { fetchCourseGroups, setCourseGroups } from '../api';
import { TYPE_LABEL, shortDay } from '../groupText';
import { overlaps } from '../../m08-templates/schedule'; // the same overlap rule as the server: same day, times intersect
import ExtraHoursTag from '../../m09-schedules/components/ExtraHoursTag';

const TYPES = ['lecture', 'tutorial', 'lab'];
const FIELD = { lecture: 'lectureGroup', tutorial: 'tutorialGroup', lab: 'labGroup' };

/** "CSEN 703 lecture 1" out of the server's clash text ("Sunday 10:00-11:30 clashes with CSEN 703 lecture 1 (…)"). */
export const clashWith = (text) => /clashes with (.+?) \(/.exec(text ?? '')?.[1] ?? null;
/** "Mon 13:45 · C7.202, Wed 08:15 · H1": every session (the template editor's wording) */
const whenText = (g) => (g.sessions ?? []).map((s) => `${shortDay(s.day)} ${s.startTime} · ${s.room}`).join(', ');
const seatsText = (g) => `${g.remainingCapacity} seat${g.remainingCapacity === 1 ? '' : 's'} left`;

/**
 * The server's clash text "Sunday 10:00-11:30 clashes with CSEN 703 lecture 1 (Sunday 10:00-11:30)" (the student's
 * other courses) as a short reason: "Clashes with CSEN 703 Lecture 1 · Sun 10:00".
 */
export function clashReason(text) {
  const m = /clashes with (.+?) \((\w+) (\d{1,2}:\d{2})/.exec(text ?? '');
  if (!m) return 'Clashes with another class';
  const label = m[1].replace(/\b(lecture|tutorial|lab)\b/, (w) => TYPE_LABEL[w] ?? w);
  return `Clashes with ${label} · ${shortDay(m[2])} ${m[3]}`;
}

/** This course's OTHER chosen groups (its lecture vs its lab, say): the server lists only clashes with other courses. */
function sameCourseClash(group, entry, code) {
  for (const t of TYPES) {
    const other = entry[t];
    if (t === group.type || !other) continue;
    for (const s of group.sessions ?? []) {
      const hit = (other.sessions ?? []).find((o) => overlaps(s, o));
      if (hit) return `Clashes with ${code} ${TYPE_LABEL[t]} ${other.groupNumber} · ${shortDay(hit.day)} ${hit.startTime}`;
    }
  }
  return null;
}

/** "CSEN 501 lab 6" (the server's wording) as "CSEN 501 Lab 6" */
const codeOf = (label) => label.replace(/ (lecture|tutorial|lab) \d+$/i, ''); // "CSEN 501 lab 6" -> "CSEN 501"
const joinCodes = (codes) => (codes.length > 1 ? `${codes.slice(0, -1).join(', ')} and ${codes[codes.length - 1]}` : codes[0]);
const prettyLabel = (label) => label.replace(/\b(lecture|tutorial|lab)\b/, (w) => TYPE_LABEL[w] ?? w);

/** "Groups picked" / "Tutorial and lab to pick" (the template editor's course status) */
function rowStatus(entry) {
  if (entry.complete) return { ok: true, text: 'Groups picked' };
  const missing = TYPES.filter((t) => entry.needs?.[t] && !entry[t]).map((t) => TYPE_LABEL[t].toLowerCase());
  const text = missing.length > 1 ? `${missing.slice(0, -1).join(', ')} and ${missing[missing.length - 1]} to pick` : `${missing[0]} to pick`;
  return { ok: false, text: text.charAt(0).toUpperCase() + text.slice(1) };
}

/**
 * MODULE 7, reqs 75-78: one course of step 2 (Assign groups), in the template editor's look (m08 GroupsStep:
 * m08-ed-acc / m08-ed-part / m08-ed-radio classes). Open: per part (LECTURE / TUTORIAL / LAB) a radio list of the
 * groups as toggle buttons ("Tutorial 2 · Mon 13:45 · C7.202" / "25 seats left"): a click selects a group, a click on
 * the selected one deselects it (aria-pressed + a check box). A group that is full or would clash with a group the
 * student already has (another course's: the server's check; this course's other part: the same overlap rule here)
 * is shown disabled with the reason ("Clashes with CSEN 701 Lab · Sat 09:00"), so a clash can't be made here; the
 * server still refuses one on save. Each change saves at once (reqs 76-78) and toasts. View only: the chosen groups.
 *   entry   the draft's course row (fetchDraft: course { creditHours }, needs, lecture/tutorial/lab = { _id, groupNumber, sessions })
 *   onSaved(schedule, { picked, removed }) · guard(fn): the journey's edit guard (coordinator)
 */
export default function CourseGroupsRow({ scheduleId, entry, entries = [], open, onToggle, onSaved, onPreview, guard = (fn) => fn(), readOnly = false }) {
  const toast = useToast();
  const course = entry.course;
  const [groups, setGroups] = useState(null);
  const [error, setError] = useState('');
  const [busy, setBusy] = useState(false);

  const load = useCallback(() => {
    setError('');
    return fetchCourseGroups(scheduleId, course._id)
      .then((d) => setGroups(d.groups))
      .catch((err) => setError(errorMessage(err)));
  }, [scheduleId, course._id]);
  useEffect(() => {
    if (open && !readOnly) load();
  }, [open, readOnly, load]);

  // The hover / keyboard-focus preview in the week (display only: nothing is selected or saved). It shows after ~80 ms and
  // hides at once; a touch tap never shows it (only a mouse pointer and :focus-visible do).
  const previewTimer = useRef(null);
  const showPreview = (info) => {
    clearTimeout(previewTimer.current);
    previewTimer.current = setTimeout(() => onPreview?.(info), 80);
  };
  const hidePreview = () => {
    clearTimeout(previewTimer.current);
    onPreview?.(null);
  };
  useEffect(
    () => () => {
      clearTimeout(previewTimer.current);
      onPreview?.(null);
    },
    [] // eslint-disable-line react-hooks/exhaustive-deps
  );

  const needed = TYPES.filter((t) => entry.needs?.[t]);
  const st = rowStatus(entry);
  const panelId = `m07-course-${course._id}`;

  const save = async (type, group) => {
    const before = entry[type];
    setBusy(true);
    try {
      const updated = await setCourseGroups(scheduleId, course._id, { [FIELD[type]]: group ? group._id : null });
      toast(group ? `${course.code} ${TYPE_LABEL[type]} ${group.groupNumber} saved` : `${course.code} ${TYPE_LABEL[type]} removed`);
      onSaved?.(updated, { picked: group ? String(group._id) : null, removed: before ? { ...before, type, code: course.code, name: course.name } : null });
      await load(); // seats and clashes change with the choice
    } catch (err) {
      toast(errorMessage(err), { tone: 'danger' });
      await load();
    } finally {
      setBusy(false);
    }
  };

  /**
   * The group of ANOTHER course of this draft that a group clashes with, when it can be replaced: { entry, type, group, name }.
   * null when it clashes with nothing in the draft (a confirmed course, say), so it stays blocked.
   */
  const findOther = (label) => {
    for (const e of entries) {
      if (e.course._id === course._id) continue;
      for (const t of TYPES) {
        const grp = e[t];
        if (grp && `${e.course.code} ${t} ${grp.groupNumber}`.toLowerCase() === label.toLowerCase()) return { entry: e, type: t, group: grp, name: prettyLabel(label) };
      }
    }
    return null;
  };

  /**
   * Replace: free the clashing group in the other course, then pick this one (the existing save, one PUT each). If the
   * second save is refused, the first is put back and the server's message is shown. The toast's Undo restores both.
   */
  const replace = async (type, group, hit) => {
    const otherId = hit.entry.course._id;
    const otherField = FIELD[hit.type];
    const before = entry[type]; // this course's group of that part, if one was picked
    setBusy(true);
    try {
      await setCourseGroups(scheduleId, otherId, { [otherField]: null });
    } catch (err) {
      toast(errorMessage(err), { tone: 'danger' });
      await load();
      setBusy(false);
      return;
    }
    let updated;
    try {
      updated = await setCourseGroups(scheduleId, course._id, { [FIELD[type]]: group._id });
    } catch (err) {
      try {
        onSaved?.(await setCourseGroups(scheduleId, otherId, { [otherField]: hit.group._id }), { picked: null, removed: null }); // put it back
      } catch {
        /* the server's message below is what matters */
      }
      toast(errorMessage(err), { tone: 'danger' });
      await load();
      setBusy(false);
      return;
    }
    onSaved?.(updated, { picked: String(group._id), removed: before ? { ...before, type, code: course.code, name: course.name } : null });
    await load();
    setBusy(false);
    const undo = async () => {
      try {
        await setCourseGroups(scheduleId, course._id, { [FIELD[type]]: before ? before._id : null });
        const restored = await setCourseGroups(scheduleId, otherId, { [otherField]: hit.group._id });
        onSaved?.(restored, { picked: before ? String(before._id) : null, removed: null });
        toast('Both groups are back as they were');
      } catch (err) {
        toast(errorMessage(err), { tone: 'danger' });
      }
      load();
    };
    toast(`${hit.entry.course.code} needs a new ${TYPE_LABEL[hit.type]}`, { action: { label: 'Undo', onClick: undo }, duration: 8000 });
  };

  /** One part (Lecture / Tutorial / Lab): the template editor's PartList, for an advising draft. */
  const part = (type) => {
    const noun = TYPE_LABEL[type].toLowerCase();
    const chosen = entry[type];
    const head = (
      <legend className="m08-ed-part__label m07-ed-part__label">
        <span>{TYPE_LABEL[type]}</span>
      </legend>
    );
    // view only: the chosen group, no radios
    if (readOnly) {
      return (
        <fieldset key={type} className="m08-ed-part">
          {head}
          {chosen ? (
            <ul className="m08-ed-radios">
              <li className="m08-ed-radio is-selected">
                <span className="m08-ed-radio__body m07-ed-radio__view">
                  <span className="m08-ed-radio__top">
                    <strong>{`${TYPE_LABEL[type]} ${chosen.groupNumber}`}</strong>
                    <span className="m08-ed-radio__when">{` · ${whenText(chosen)}`}</span>
                  </span>
                </span>
              </li>
            </ul>
          ) : (
            <p className="m08-ed-muted">{`No ${noun} chosen.`}</p>
          )}
        </fieldset>
      );
    }
    const list = (groups ?? []).filter((g) => g.type === type);
    // why a group can't be picked now (the selected one never is blocked: it can always be deselected)
    // swap = the one case that can be replaced: it clashes with exactly one group, of another course of this draft, and
    // nothing in this course; the schedule is a draft here (a locked one is read only), the server still has the last word
    const swapOf = (g) => {
      if (g.isCurrent || g.full || !g.clashes?.length || sameCourseClash(g, entry, course.code)) return null;
      const labels = [...new Set(g.clashes.map(clashWith))];
      if (labels.length !== 1 || !labels[0]) return null;
      return findOther(labels[0]);
    };
    const reasonOf = (g) => {
      if (g.isCurrent) return null;
      if (g.full) return 'Full · no seats left';
      if (g.clashes?.length) {
        const labels = [...new Set(g.clashes.map(clashWith))].filter(Boolean);
        if (swapOf(g)) return null; // replaceable: not blocked
        // codes only; the full detail (type, number, day, time) is the row's title and aria-label
        return labels.length ? `Clashes with ${joinCodes([...new Set(labels.map(codeOf))])}` : 'Clashes with another class';
      }
      return sameCourseClash(g, entry, course.code);
    };
    const name = `m07-${course._id}-${type}`;
    return (
      <fieldset key={type} className="m08-ed-part" disabled={busy}>
        {head}
        {list.length > 0 && (
          <ul className="m08-ed-radios m07-ag-opts">
            {list.map((g) => {
              const on = g.isCurrent;
              const reason = reasonOf(g);
              const swap = swapOf(g);
              const detail = g.clashes?.length ? [...new Set(g.clashes.map((c) => `${clashReason(c)}`))].join('; ') : null; // the full wording
              const gname = `${course.code} ${TYPE_LABEL[type]} ${g.groupNumber}`;
              const swapCode = swap ? codeOf(swap.name) : null;
              const ghost = g.sessions?.map((x) => ({ ...x, code: course.code, tag: `${TYPE_LABEL[type]} ${g.groupNumber}` })) ?? [];
              const info = on
                ? { state: 'selected', hlKey: String(g._id) }
                : swap
                ? { state: 'swap', ghost } // both groups are shown stacked at full strength (nothing dimmed)
                : reason
                ? { state: 'blocked', ghost }
                : { state: 'free', ghost, dimKey: entry[type] ? String(entry[type]._id) : null }; // picking it replaces this course's chosen one of the part
              const why = `${name}-${g._id}-why`;
              // a group chosen before a clash rule existed can still clash: say so, it can be deselected
              const clash = on && g.clashes?.length ? clashReason(g.clashes[0]) : null;
              // selected rows keep their seats line (same height as the others); a clash the selected group already has is told instead
              let status = seatsText(g);
              if (reason) status = reason;
              else if (swap) status = `Clashes with ${swapCode}`;
              else if (on && clash) status = `Clashes with ${joinCodes([...new Set(g.clashes.map((c) => codeOf(clashWith(c) ?? '')))])}`; // else: the seats line, like every row
              return (
                <li key={g._id} className={`m08-ed-radio m07-ag-opt${on ? ' is-selected' : ''}${reason ? ' is-off' : ''}${swap ? ' is-swap' : ''}`}>
                  <button
                    type="button"
                    className="m07-ag-opt__btn"
                    aria-pressed={swap ? undefined : on}
                    aria-label={
                      swap
                        ? `Replace ${swap.name} with ${gname}. ${detail}`
                        : on
                        ? `${gname}, selected. Click to deselect.${detail ? ` ${detail}` : ''}`
                        : reason && detail
                        ? `${gname}. ${detail}. Not available.`
                        : undefined
                    }
                    title={detail ?? undefined}
                    aria-disabled={reason ? true : undefined}
                    aria-describedby={status ? why : undefined}
                    onPointerEnter={(e) => e.pointerType === 'mouse' && showPreview(info)}
                    onPointerLeave={hidePreview}
                    onFocus={(e) => e.currentTarget.matches(':focus-visible') && showPreview(info)}
                    onBlur={hidePreview}
                    onClick={() => {
                      hidePreview();
                      if (reason || busy) return;
                      if (swap) guard(() => replace(type, g, swap));
                      else guard(() => save(type, on ? null : g));
                    }}
                  >
                    {swap ? (
                      <span className="m07-ag-opt__swap" aria-hidden="true">
                        <Icon name="swap" size={14} />
                      </span>
                    ) : (
                      <span className="m07-ag-opt__box" aria-hidden="true">
                        {on && <Icon name="check" size={12} strokeWidth={3} />}
                      </span>
                    )}
                    <span className="m08-ed-radio__body">
                      <span className="m08-ed-radio__top">
                        <strong>{`${TYPE_LABEL[type]} ${g.groupNumber}`}</strong>
                        <span className="m08-ed-radio__when">{` · ${whenText(g)}`}</span>
                      </span>
                      {status && (
                        <span id={why} className={`m08-ed-radio__status is-${reason || swap ? 'muted' : clash ? 'warning' : 'success'}`}>
                          {status}
                          {swap && <span className="m07-ag-opt__link">{' · click to replace'}</span>}
                        </span>
                      )}
                    </span>
                  </button>
                </li>
              );
            })}
          </ul>
        )}
        {groups && list.length > 0 && list.every((g) => reasonOf(g)) && <p className="m08-ed-muted">{`No ${noun} can be picked right now.`}</p>}
      </fieldset>
    );
  };

  return (
    <li className={`m08-ed-acc__item${open ? ' is-open' : ''}`} data-code={course.code}>
      <div className="m08-ed-acc__head">
        <button type="button" className="m08-ed-acc__btn" aria-expanded={open} aria-controls={panelId} onClick={onToggle}>
          <Icon name={open ? 'chevDown' : 'chevRight'} size={15} />
          <span className="m08-ed-acc__text">
            <span className="m08-ed-acc__title">
              <strong className="ot-mono">{course.code}</strong>
              <span className="m08-ed-acc__name">{course.name}</span>
            </span>
            <span className={`m08-ed-acc__status ${st.ok ? 'is-ok' : 'is-todo'}`}>
              {st.ok && <Icon name="check" size={12} />}
              {`${st.text} · ${course.creditHours ?? 0} credit hours`}
            </span>
            {/* a course added with its extra-hours request: assign its groups like any other (they hold seats) */}
            <ExtraHoursTag extraHours={entry.extraHours} />
          </span>
        </button>
      </div>
      {open && (
        <div className="m08-ed-acc__panel" id={panelId}>
          {error && <p className="m07-ed-error">{error}</p>}
          {!readOnly && !groups && !error ? <Spinner /> : needed.map(part)}
        </div>
      )}

    </li>
  );
}
