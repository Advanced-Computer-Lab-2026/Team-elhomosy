import { useState } from 'react';
import { Icon, IconButton } from '../../../components/ui';
import { GROUP_FIELDS, TYPE_LABEL, TYPE_SHORT, shortDay } from '../schedule';
import WeekGrid from './WeekGrid';

/**
 * MODULE 8 (reqs 28-29): the groups part of the template editor, in two columns:
 *   left   "Courses": the chosen courses as a list (one open at a time, "Groups picked" / "Tutorial to pick", remove ×),
 *          "+ Add course" under it (CoursePicker, passed as `addCourse`); an open course shows per part (Lecture / Tutorial / Lab)
 *          a radio list of the groups that CAN be picked ("n seats left" · "Used by 7CS1 · can be moved"); the ones
 *          that can't (clash, full, no way to move them) fold into "n other tutorials can't be used ›", one reason each
 *   right  "<7CS4>'s week": only the groups chosen so far; the one picked last is dashed. `changes` goes under it
 * ed: the useTemplateEditor state. openId / onOpen: the open course. justPicked: the groupKey of the last pick (reset when another course opens).
 */

/** The week's sessions as WeekGrid blocks: "CSEN 701" / "LEC 1 · H1". */
export const weekBlocks = (sessions) => sessions.map((s) => ({ ...s, tag: `${TYPE_SHORT[s.type]} ${s.groupNumber}` }));

/** "3 courses · 9 credit hours · no clashes" */
export function WeekSummary({ ed }) {
  const n = ed.fullRows.length;
  return (
    <span className="m08-ed-sum">
      {`${n} course${n === 1 ? '' : 's'} · ${ed.creditHours} credit hours · `}
      {ed.clashes.length === 0 ? (
        <span className="is-ok">no clashes</span>
      ) : (
        <span className="is-bad">{`${ed.clashes.length} clash${ed.clashes.length === 1 ? '' : 'es'}`}</span>
      )}
    </span>
  );
}

const whenText = (g) => g.sessions.map((s) => `${shortDay(s.day)} ${s.startTime} · ${s.room}`).join(', ');
const seatsText = (g) => `${g.remainingCapacity} seat${g.remainingCapacity === 1 ? '' : 's'} left`;

/** The line under a group you can pick. */
function statusOf(o) {
  const g = o.group;
  if (o.state === 'current' && o.take) return { tone: 'purple', text: `Moves from ${o.take.owner} when you save` };
  if (o.state === 'current' && o.clashText) return { tone: 'warning', text: `Clashes with ${o.clashText}` };
  if (o.state === 'swap') return { tone: 'purple', text: `Used by ${g.usedBy} · can be moved` };
  return { tone: 'success', text: seatsText(g) };
}

/** One short reason a group can't be used. */
function whyNot(o, type) {
  if (o.state === 'clash') return `Clashes with ${o.clashText}`;
  if (o.state === 'full') return 'Full';
  if (/^No free /.test(o.reason)) return `Used by ${o.group.usedBy}, which has no other free ${type}`;
  return `Used by ${o.group.usedBy}: ${o.reason.charAt(0).toLowerCase()}${o.reason.slice(1)}`;
}

const BLOCKED = ['clash', 'full', 'blocked'];

function PartList({ row, type, field, ed, onPicked }) {
  const [showBlocked, setShowBlocked] = useState(false);
  const options = ed.optionsFor(row, type, field);
  const usable = options.filter((o) => !BLOCKED.includes(o.state));
  const blocked = options.filter((o) => BLOCKED.includes(o.state));
  const name = `m08-${row.offering}-${field}`;
  const noun = TYPE_LABEL[type].toLowerCase();
  const listId = `${name}-blocked`;
  return (
    <fieldset className="m08-ed-part">
      <legend className="m08-ed-part__label">{TYPE_LABEL[type]}</legend>
      {usable.length > 0 && (
        <ul className="m08-ed-radios">
          {usable.map((o) => {
            const on = o.state === 'current';
            const st = statusOf(o);
            return (
              <li key={o.group._id} className={`m08-ed-radio${on ? ' is-selected' : ''}`}>
                <label>
                  <input
                    type="radio"
                    name={name}
                    checked={on}
                    onChange={() => {
                      if (!o.onPick) return;
                      o.onPick();
                      if (o.state === 'free') onPicked(`${row.offering}|${o.group._id}`);
                    }}
                  />
                  <span className="m08-ed-radio__body">
                    <span className="m08-ed-radio__top">
                      <strong>{`${TYPE_LABEL[type]} ${o.group.groupNumber}`}</strong>
                      <span className="m08-ed-radio__when">{` · ${whenText(o.group)}`}</span>
                    </span>
                    <span className={`m08-ed-radio__status is-${st.tone}`}>{st.text}</span>
                  </span>
                </label>
              </li>
            );
          })}
        </ul>
      )}
      {usable.length === 0 && <p className="m08-ed-muted">{`No ${noun} can be picked right now.`}</p>}
      {blocked.length > 0 && (
        <>
          <button type="button" className="m08-ed-more" aria-expanded={showBlocked} aria-controls={listId} onClick={() => setShowBlocked((v) => !v)}>
            {`${blocked.length} other ${noun}${blocked.length === 1 ? '' : 's'} can't be used`}
            <Icon name={showBlocked ? 'chevDown' : 'chevRight'} size={13} />
          </button>
          {showBlocked && (
            <ul className="m08-ed-blocked" id={listId}>
              {blocked.map((o) => {
                const why = whyNot(o, noun);
                const full = `${TYPE_LABEL[type]} ${o.group.groupNumber} · ${whenText(o.group)} · ${why}`;
                return (
                  <li key={o.group._id} title={full}>
                    <strong>{`${TYPE_LABEL[type]} ${o.group.groupNumber}`}</strong>
                    {` · ${why}`}
                  </li>
                );
              })}
            </ul>
          )}
        </>
      )}
    </fieldset>
  );
}

/** "Tutorial and lab to pick" / "Groups picked" for a course row's header. */
function rowStatus(ed, r) {
  if (ed.rowComplete(r)) return { ok: true, text: 'Groups picked' };
  const missing = GROUP_FIELDS.filter(([type, field]) => !r[field] && r.offeringDoc.groups.some((g) => g.type === type)).map(([type]) => TYPE_LABEL[type].toLowerCase());
  const text = missing.length > 1 ? `${missing.slice(0, -1).join(', ')} and ${missing[missing.length - 1]} to pick` : `${missing[0]} to pick`;
  return { ok: false, text: text.charAt(0).toUpperCase() + text.slice(1) };
}

export default function GroupsStep({ ed, openId, onOpen, justPicked, onPicked, changes = null, addCourse }) {
  const n = ed.fullRows.length;
  return (
    <div className="m08-ed-split">
      <div className="m08-ed-pick">
        <div className="m08-ed-courses__head">
          <h2 className="m08-ed-h2">Courses</h2>
          <span className="m08-ed-muted">{`${n} course${n === 1 ? '' : 's'} · ${ed.creditHours} credit hours`}</span>
        </div>

        {n === 0 ? (
          <p className="m08-ed-muted">{`No courses yet. Add the courses ${ed.studyGroup !== '—' ? ed.studyGroup : 'this study group'} takes, then pick their groups here.`}</p>
        ) : (
          <ul className="m08-ed-acc">
            {ed.fullRows.map((r) => {
              const open = r.offering === openId;
              const st = rowStatus(ed, r);
              const panelId = `m08-course-${r.offering}`;
              return (
                <li key={r.offering} className={`m08-ed-acc__item${open ? ' is-open' : ''}`}>
                  <div className="m08-ed-acc__head">
                    <button type="button" className="m08-ed-acc__btn" aria-expanded={open} aria-controls={panelId} onClick={() => onOpen(open ? null : r.offering)}>
                      <Icon name={open ? 'chevDown' : 'chevRight'} size={15} />
                      <span className="m08-ed-acc__text">
                        <span className="m08-ed-acc__title">
                          <strong className="ot-mono">{r.course.code}</strong>
                          <span className="m08-ed-acc__name">{r.course.name}</span>
                        </span>
                        <span className={`m08-ed-acc__status ${st.ok ? 'is-ok' : 'is-todo'}`}>
                          {st.ok && <Icon name="check" size={12} />}
                          {`${st.text} · ${r.course.creditHours} credit hours`}
                        </span>
                      </span>
                    </button>
                    <IconButton icon="x" label={`Remove ${r.course.code}`} size={15} onClick={() => ed.removeCourse(r.offering)} />
                  </div>
                  {open && (
                    <div className="m08-ed-acc__panel" id={panelId}>
                      {GROUP_FIELDS.filter(([type]) => r.offeringDoc.groups.some((g) => g.type === type)).map(([type, field]) => (
                        <PartList key={`${r.offering}-${field}`} row={r} type={type} field={field} ed={ed} onPicked={onPicked} />
                      ))}
                    </div>
                  )}
                </li>
              );
            })}
          </ul>
        )}
        {addCourse}
      </div>

      <div className="m08-ed-week">
        <div className="m08-ed-week__head">
          <h2 className="m08-ed-h2">{`${ed.studyGroup}'s week`}</h2>
          {n > 0 && <WeekSummary ed={ed} />}
        </div>
        {n === 0 ? (
          <p className="m08-ed-muted m08-ed-week__empty">Add courses to build the week</p>
        ) : (
          <>
            <WeekGrid sessions={weekBlocks(ed.chosenSessions)} compact twoLine rowHeight={64} highlightKeys={justPicked ? [justPicked] : undefined} />
            <p className="m08-ed-muted">The dashed block is the group you just picked. It updates as you choose.</p>
          </>
        )}
        {changes}
      </div>
    </div>
  );
}
