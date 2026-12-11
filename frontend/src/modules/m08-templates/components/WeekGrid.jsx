import { Fragment } from 'react';
import { Icon } from '../../../components/ui';
import { DAYS, GUC_SLOTS } from '../../../constants/enums';
import { TYPE_SHORT, shortDay, slotIndexOf } from '../schedule';
import { assistTarget } from '../../../assistant/driver/assistId';

/**
 * Weekly timetable for Module 8 (templates, swap groups): days down the side, the five GUC slots across,
 * one colour per course, and a striped "Day off" row for a day without classes.
 * Uses the shared .ot-sched styles. Module 9 owns the app-wide calendar; switch to it once it exists.
 *
 * sessions: [{ day, startTime, endTime, room, code, name, type, color, ...pick }]   (color = course index 0-4;
 *   name = course name, shown under the code when given)
 *   Plain sessions are the chosen classes. For picking groups on the grid, a session can also have:
 *   - variant: 'option' (dashed, click to choose) | 'swap' (purple, another study group's: click to take it)
 *              | 'blocked' (red, would clash, not clickable)
 *   - groupNumber, reason (tooltip for blocked), owner (study group, for swap), groupKey (all sessions of one
 *     group share it), onPick()
 *   Optional on plain sessions (other pages leave them out and look the same as before):
 *   - tag:       text instead of the type, e.g. "LEC 1" (the group number with its type)
 *   - clashWith: e.g. "MATH 501 TUT 4": danger border + light danger background + "Clashes with ..." under the code
 *   - onPick:    makes the block a button (Module 9's My schedule: select the course / request a slot change)
 *   - note:      one small line under the name, e.g. "Change pending" (Module 9's My schedule)
 * hoverKey / onHover(groupKey | null): highlight every session of the group under the mouse.
 * Optional (the template editor; other pages leave them out and look the same as before):
 *   - highlightKeys: groupKeys drawn with a 2px dashed border in their course colour (e.g. the group just picked)
 *   - twoLine:       each block is "<CODE>" on line 1 and "<tag> · <room>" on line 2 (one line each, ellipsis)
 *   - className (on a session): an extra class on its block, e.g. a fade-in / fade-out / ghost (Module 7's step 2)
 * ghosts (optional, display only; Module 7's step 2 hover preview): [{ day, startTime, endTime, room, code, tag, state }] drawn OVER
 *   their slot (position: absolute, so nothing moves), aria-hidden, state = a class suffix (is-free | is-swap | is-blocked).
 * assistPrefix (optional; Module 9's Weekly Schedule): each cell gets data-assist "<prefix>.<day>.<slot>" for Hey Slotify
 *   (frontend/src/assistant/targets.md); left out, nothing changes.
 * stackClashes (optional; Module 7's step 2): a slot with two or more groups in it (a real clash, or a hovered clashing ghost)
 *   shows them stacked in equal parts of the SAME cell (never overlapping, the row does not grow), a red "Clash" flag, and
 *   "+n more" after the second. Without it, clashes look as before.
 * compact: smaller cells (the template pop-up); rooms are hidden unless showRooms
 * rowHeight / showRooms: fine-tune (e.g. a tight full schedule that still shows rooms)
 */
export default function WeekGrid({ sessions = [], compact = false, hoverKey = null, onHover, rowHeight, showRooms, highlightKeys, twoLine = false, ghosts = [], stackClashes = false, assistPrefix }) {
  const minHeight = rowHeight ?? (compact ? 44 : 66); // compact (pop-ups): 6 rows fit a 768px-high laptop screen
  const rooms = showRooms ?? !compact;

  return (
    <div className="ot-sched" role="table" aria-label="Weekly schedule">
      <div className="ot-sched__corner" role="columnheader" />
      {GUC_SLOTS.map((s) => (
        <div key={s.slot} className="ot-sched__slot" role="columnheader">
          <div className="ot-sched__slotname">Slot {s.slot}</div>
          <div className="ot-sched__slottime">
            {s.start} – {s.end}
          </div>
        </div>
      ))}

      {DAYS.map((day, row) => {
        const today = sessions.filter((s) => s.day === day);
        const ghostsToday = ghosts.filter((g) => g.day === day);
        const firstRow = row === 0 ? { borderTop: 'none' } : undefined;
        return (
          <Fragment key={day}>
            {/* the grid is flat (no row wrappers), so the first row drops its top border here */}
            <div className="ot-sched__day" role="rowheader" style={firstRow}>
              {shortDay(day)}
            </div>
            {today.length === 0 && ghostsToday.length === 0 ? (
              <div className="ot-sched__off" style={{ height: minHeight, ...firstRow }}>
                <Icon name="moon" size={14} />
                Day off
              </div>
            ) : (
              GUC_SLOTS.map((slot, col) => {
                const here = today.filter((s) => slotIndexOf(s) === col);
                const chosenHere = here.filter((s) => !s.variant).length;
                const ghostsHere = ghostsToday.filter((g) => slotIndexOf(g) === col);
                // clash stacking: the groups already here, then a hovered clashing (replaceable) group
                const clashItems = stackClashes ? [...here.filter((s) => !s.variant).map((s) => ({ ...s, ghost: false })), ...ghostsHere.filter((g) => g.state === 'swap').map((g) => ({ ...g, ghost: true }))] : [];
                if (clashItems.length > 1) {
                  const shown = clashItems.slice(0, 2);
                  const more = clashItems.length - shown.length;
                  const line = (s) => `${s.code} ${s.tag ?? TYPE_SHORT[s.type]}${s.room ? ` · ${s.room}` : ''}`;
                  return (
                    <div key={slot.slot} className="ot-sched__cell" role="cell" style={{ height: 'auto', minHeight, ...firstRow, position: 'relative' }} {...(assistPrefix && assistTarget(assistPrefix, day, slot.slot))}>
                      <div className="ot-sched__clash" role="group" aria-label={`Clash: ${clashItems.map(line).join(' and ')}`}>
                        {shown.map((s, k) => (
                          <div key={k} className={`ot-sched__clashitem${s.ghost ? ' is-ghost' : ''}`} title={line(s)}>
                            <span className="ot-sched__clashtop">
                              <span className="ot-sched__code">{s.code}</span>
                              {k === 0 && <span className="ot-sched__clashflag">Clash</span>}
                            </span>
                            <span className="ot-sched__clashsub">{s.room ? `${s.tag ?? TYPE_SHORT[s.type]} · ${s.room}` : s.tag ?? TYPE_SHORT[s.type]}</span>
                          </div>
                        ))}
                        {more > 0 && <span className="ot-sched__clashmore">{`+${more} more`}</span>}
                      </div>
                    </div>
                  );
                }
                return (
                  <div
                    key={slot.slot}
                    className="ot-sched__cell"
                    role="cell"
                    style={{ height: 'auto', minHeight, ...firstRow, display: 'flex', flexDirection: 'column', gap: 3, position: 'relative' }}
                    {...(assistPrefix && assistTarget(assistPrefix, day, slot.slot))}
                  >
                    {here.map((s, k) => (
                      <Block
                        key={k}
                        s={s}
                        clash={!s.variant && chosenHere > 1}
                        stacked={here.length > 1}
                        rooms={rooms}
                        compact={compact}
                        hoverKey={hoverKey}
                        onHover={onHover}
                        highlighted={Boolean(s.groupKey && highlightKeys?.includes(s.groupKey))}
                        twoLine={twoLine}
                      />
                    ))}
                    {ghostsHere.map((g, k) => (
                      <div key={`ghost${k}`} className={`ot-sched__ghost is-${g.state}`} aria-hidden="true">
                        <span className="ot-sched__code">{g.code}</span>
                        <span>{g.room ? `${g.tag} · ${g.room}` : g.tag}</span>
                      </div>
                    ))}
                  </div>
                );
              })
            )}
          </Fragment>
        );
      })}
    </div>
  );
}

function Block({ s, clash, stacked, rooms, compact, hoverKey, onHover, highlighted = false, twoLine = false }) {
  const bg = `var(--course-${s.color + 1}-bg)`;
  const fg = `var(--course-${s.color + 1}-fg)`;
  const hovered = s.groupKey && s.groupKey === hoverKey;
  const when = `${s.day} ${s.startTime}–${s.endTime} · ${s.room}`;
  // 'leaving' / 'arriving': a group being moved out of / into (a slot-change review): drawn as a normal block, outlined
  // in red / blue
  const moving = s.variant === 'leaving' || s.variant === 'arriving';
  const special = Boolean(s.variant) && !moving;

  let style = { background: bg, color: fg };
  const course = s.name ? `${s.code} ${s.name}` : s.code;
  let title = `${course} ${TYPE_SHORT[s.type]} · ${when}`;
  if (s.variant === 'leaving') {
    style = { background: bg, color: fg, border: '2px solid var(--danger)' };
    title = `${title} · Current group, requested to leave`;
  } else if (s.variant === 'arriving') {
    style = { background: 'var(--surface)', color: fg, border: '2px solid var(--info)' };
    title = `${title} · New group`;
  } else if (s.variant === 'option') {
    style = { background: hovered ? bg : 'var(--surface)', color: fg, border: `1.5px dashed ${fg}` };
    title = `Choose ${s.code} ${TYPE_SHORT[s.type]} ${s.groupNumber} · ${when}`;
  } else if (s.variant === 'swap') {
    style = { background: hovered ? 'var(--purple-bg)' : 'var(--surface)', color: 'var(--purple)', border: '1.5px dashed var(--purple)' };
    title = `Take from ${s.owner}: ${s.code} ${TYPE_SHORT[s.type]} ${s.groupNumber} · ${when}`;
  } else if (s.variant === 'blocked') {
    style = { background: 'var(--danger-bg)', color: 'var(--danger)', border: '1.5px dashed var(--danger)', cursor: 'not-allowed' };
    title = `${s.code} ${TYPE_SHORT[s.type]} ${s.groupNumber} · ${when} · ${s.reason}`;
  } else if (s.clashWith) {
    style = { background: 'var(--danger-bg)', color: 'var(--danger)', border: '1.5px solid var(--danger)' };
    title = `${title} · Clashes with ${s.clashWith}`;
  } else if (clash) {
    style = { ...style, outline: '2px solid var(--danger)' };
  }
  if (highlighted) style = { ...style, border: `2px dashed ${fg}` };
  if (hovered && s.variant !== 'blocked') style = { ...style, boxShadow: '0 0 0 2px var(--primary)' };
  if (stacked) style = { ...style, height: 'auto', flex: '1 1 auto', padding: '3px 6px' };

  const label = special ? `${TYPE_SHORT[s.type]} ${s.groupNumber}` : s.tag ?? TYPE_SHORT[s.type];
  const oneLine = { display: 'block', overflow: 'hidden', textOverflow: 'ellipsis', whiteSpace: 'nowrap' };
  const content = twoLine ? (
    <>
      <span className="ot-sched__code" style={oneLine}>
        {s.code}
      </span>
      <span style={{ ...oneLine, font: '500 11px/1.3 var(--font-sans)' }}>{s.room ? `${label} · ${s.room}` : label}</span>
    </>
  ) : (
    <>
      <div className="ot-row" style={{ gap: 4, justifyContent: 'space-between', flexWrap: 'nowrap' }}>
        <span className="ot-sched__code">{special ? label : s.code}</span>
        {!special && <span className="ot-sched__type">{label}</span>}
        {s.variant === 'blocked' && <Icon name="alert" size={12} />}
        {s.variant === 'swap' && <Icon name="swap" size={12} />}
      </div>
      {/* course name: up to 2 lines, 1 line in compact grids (pop-ups) */}
      {s.name && !stacked && (
        <span className="ot-sched__name" style={{ font: '500 11px/1.25 var(--font-sans)', display: '-webkit-box', WebkitLineClamp: compact ? 1 : 2, WebkitBoxOrient: 'vertical', overflow: 'hidden', opacity: 0.9 }}>
          {s.name}
        </span>
      )}
      {s.variant === 'swap' && <span style={{ fontSize: 11, fontWeight: 600 }}>{s.owner}</span>}
      {!s.variant && s.clashWith && <span style={{ font: '600 11px/1.25 var(--font-sans)' }}>{`Clashes with ${s.clashWith}`}</span>}
      {!s.variant && s.note && <span className="ot-sched__note" style={{ font: '600 11px/1.25 var(--font-sans)' }}>{s.note}</span>}
      {rooms && !stacked && (
        <span className="ot-sched__room">
          <Icon name="pin" size={11} />
          {s.room}
        </span>
      )}
    </>
  );

  const hoverProps = s.groupKey && onHover ? { onMouseEnter: () => onHover(s.groupKey), onMouseLeave: () => onHover(null) } : {};

  // option / swap blocks, and a plain block with onPick (optional; other pages leave it out), are buttons
  if (s.variant === 'option' || s.variant === 'swap' || (!s.variant && s.onPick)) {
    return (
      <button type="button" className={s.className ? `ot-sched__block ${s.className}` : 'ot-sched__block'} data-clickable="true" style={style} title={title} aria-label={title} onClick={s.onPick} onFocus={hoverProps.onMouseEnter} onBlur={hoverProps.onMouseLeave} {...hoverProps}>
        {content}
      </button>
    );
  }
  return (
    <div className={s.className ? `ot-sched__block ${s.className}` : 'ot-sched__block'} style={style} title={title} aria-label={title} {...hoverProps}>
      {content}
    </div>
  );
}
