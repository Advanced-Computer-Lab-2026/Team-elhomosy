import { useCallback, useEffect, useState } from 'react';
import { ConfirmDialog, Icon, Spinner, useToast } from '../../../components/ui';
import { errorMessage } from '../../../api/client';
import { fetchCourseGroups, setCourseGroups } from '../api';
import { TYPE_LABEL, shortDay } from '../groupText';

const TYPES = ['lecture', 'tutorial', 'lab'];
const FIELD = { lecture: 'lectureGroup', tutorial: 'tutorialGroup', lab: 'labGroup' };

/** "CSEN 703 lecture 1" out of the server's clash text ("Sunday 10:00-11:30 clashes with CSEN 703 lecture 1 (…)"). */
export const clashWith = (text) => /clashes with (.+?) \(/.exec(text ?? '')?.[1] ?? null;
/** "Mon 13:45 · C7.202, Wed 08:15 · H1": every session (the template editor's wording) */
const whenText = (g) => (g.sessions ?? []).map((s) => `${shortDay(s.day)} ${s.startTime} · ${s.room}`).join(', ');
const seatsText = (g) => `${g.remainingCapacity} seat${g.remainingCapacity === 1 ? '' : 's'} left`;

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
 * groups that CAN be picked ("Tutorial 2 · Mon 13:45 · C7.202" / "25 seats left"); full or clashing ones fold into
 * "n other tutorials can't be used ›" with one reason each. A pick saves at once (req 76-78) and toasts
 * "ELCT 301 Tutorial 3 saved"; "Remove" unassigns a part after a confirm. View only: the chosen groups, no radios.
 *   entry   the draft's course row (fetchDraft: course { creditHours }, needs, lecture/tutorial/lab = { _id, groupNumber, sessions })
 *   onSaved(schedule, { picked, removed }) · guard(fn): the journey's edit guard (coordinator)
 */
export default function CourseGroupsRow({ scheduleId, entry, open, onToggle, onSaved, guard = (fn) => fn(), readOnly = false }) {
  const toast = useToast();
  const course = entry.course;
  const [groups, setGroups] = useState(null);
  const [error, setError] = useState('');
  const [busy, setBusy] = useState(false);
  const [toRemove, setToRemove] = useState(null); // the part to unassign (confirm)
  const [folded, setFolded] = useState({}); // part -> the "can't be used" list is open

  const load = useCallback(() => {
    setError('');
    return fetchCourseGroups(scheduleId, course._id)
      .then((d) => setGroups(d.groups))
      .catch((err) => setError(errorMessage(err)));
  }, [scheduleId, course._id]);
  useEffect(() => {
    if (open && !readOnly) load();
  }, [open, readOnly, load]);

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

  /** One part (Lecture / Tutorial / Lab): the template editor's PartList, for an advising draft. */
  const part = (type) => {
    const noun = TYPE_LABEL[type].toLowerCase();
    const chosen = entry[type];
    const head = (
      <legend className="m08-ed-part__label m07-ed-part__label">
        <span>{TYPE_LABEL[type]}</span>
        {!readOnly && chosen && (
          <button type="button" className="m07-ed-remove" onClick={() => setToRemove(type)}>
            Remove
          </button>
        )}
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
    const reasonOf = (g) => (g.isCurrent ? null : g.full ? 'Full' : g.clashes?.length ? `Clashes with ${clashWith(g.clashes[0]) ?? 'another class'}` : null);
    const usable = list.filter((g) => !reasonOf(g));
    const blocked = list.filter((g) => reasonOf(g));
    const name = `m07-${course._id}-${type}`;
    const listId = `${name}-blocked`;
    return (
      <fieldset key={type} className="m08-ed-part" disabled={busy}>
        {head}
        {usable.length > 0 && (
          <ul className="m08-ed-radios">
            {usable.map((g) => {
              const on = g.isCurrent;
              const clash = on && g.clashes?.length ? clashWith(g.clashes[0]) : null;
              return (
                <li key={g._id} className={`m08-ed-radio${on ? ' is-selected' : ''}`}>
                  <label>
                    <input type="radio" name={name} checked={on} onChange={() => !on && guard(() => save(type, g))} />
                    <span className="m08-ed-radio__body">
                      <span className="m08-ed-radio__top">
                        <strong>{`${TYPE_LABEL[type]} ${g.groupNumber}`}</strong>
                        <span className="m08-ed-radio__when">{` · ${whenText(g)}`}</span>
                      </span>
                      <span className={`m08-ed-radio__status is-${clash ? 'warning' : 'success'}`}>{clash ? `Clashes with ${clash}` : seatsText(g)}</span>
                    </span>
                  </label>
                </li>
              );
            })}
          </ul>
        )}
        {groups && usable.length === 0 && <p className="m08-ed-muted">{`No ${noun} can be picked right now.`}</p>}
        {blocked.length > 0 && (
          <>
            <button type="button" className="m08-ed-more" aria-expanded={Boolean(folded[type])} aria-controls={listId} onClick={() => setFolded((f) => ({ ...f, [type]: !f[type] }))}>
              {`${blocked.length} other ${noun}${blocked.length === 1 ? '' : 's'} can't be used`}
              <Icon name={folded[type] ? 'chevDown' : 'chevRight'} size={13} />
            </button>
            {folded[type] && (
              <ul className="m08-ed-blocked" id={listId}>
                {blocked.map((g) => (
                  <li key={g._id} title={`${TYPE_LABEL[type]} ${g.groupNumber} · ${whenText(g)} · ${reasonOf(g)}`}>
                    <strong>{`${TYPE_LABEL[type]} ${g.groupNumber}`}</strong>
                    {` · ${reasonOf(g)}`}
                  </li>
                ))}
              </ul>
            )}
          </>
        )}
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
          </span>
        </button>
      </div>
      {open && (
        <div className="m08-ed-acc__panel" id={panelId}>
          {error && <p className="m07-ed-error">{error}</p>}
          {!readOnly && !groups && !error ? <Spinner /> : needed.map(part)}
        </div>
      )}

      <ConfirmDialog
        open={Boolean(toRemove)}
        onClose={() => setToRemove(null)}
        onConfirm={() => {
          const t = toRemove;
          setToRemove(null);
          guard(() => save(t, null));
        }}
        title={toRemove ? `Remove ${course.code} ${TYPE_LABEL[toRemove]} ${entry[toRemove]?.groupNumber ?? ''}?` : ''}
        confirmLabel="Remove"
      >
        Its seat is given back. The course needs a {toRemove ? TYPE_LABEL[toRemove].toLowerCase() : 'group'} again before the schedule can be marked ready.
      </ConfirmDialog>
    </li>
  );
}
