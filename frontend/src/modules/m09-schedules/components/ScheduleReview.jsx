import { Link } from 'react-router-dom';
import { Button, Icon } from '../../../components/ui';
import { DAYS } from '../../../constants/enums';
import { TYPE_SHORT } from '../../m08-templates/schedule';
import { STANDING_LABELS } from '../advisingSchedules';
import { formatDateTime, majorLabel } from '../removalRequests';

/**
 * MODULE 9 (reqs 79-82): the parts of the advising schedule details page inside its one card.
 *   FactsStrip      Student ID · Major · Standing · Advisor · Term
 *   weekSessions()  the chosen groups for Module 8's WeekGrid, tagged "LEC 1" and marked where they clash
 *   ReviewList      "Before it can be marked ready / processed": the validation issues (79) and the processing
 *                   blockers (81) as YOU CAN FIX and WAITING ON OTHERS, one plain sentence per row with a button
 *                   that goes where it is fixed
 */

/* ------------------------------------------------------------------ facts strip */

export function FactsStrip({ schedule }) {
  const st = schedule.student;
  const facts = [
    { label: 'Student ID', value: st?.studentId ? <span className="ot-mono m09-sd-fact__mono">{st.studentId}</span> : '—' },
    { label: 'Major', value: st ? `${majorLabel(st.major)} · semester ${st.currentSemester}` : '—' },
    { label: 'Standing', value: STANDING_LABELS[st?.academicStanding] ?? '—', tone: st?.academicStanding === 'probation' ? 'danger' : null },
    { label: 'Advisor', value: schedule.advisor?.fullName ?? 'Unassigned', tone: schedule.advisor ? null : 'warning' },
    { label: 'Term', value: `${schedule.term?.name ?? '—'} · v${schedule.version}` },
  ];
  return (
    <dl className="m09-sd-facts">
      {facts.map((f) => (
        <div key={f.label} className="m09-sd-fact">
          <dt>{f.label}</dt>
          <dd className={f.tone ? `is-${f.tone}` : undefined}>{f.value}</dd>
        </div>
      ))}
    </dl>
  );
}

/* ------------------------------------------------------------------ week */

const minutes = (t) => {
  const [h, m] = t.split(':').map(Number);
  return h * 60 + m;
};
const overlap = (a, b) => a.day === b.day && minutes(a.startTime) < minutes(b.endTime) && minutes(b.startTime) < minutes(a.endTime);

/** The schedule's chosen groups as WeekGrid sessions: one colour per course, "LEC 1" tags, and clashes marked. */
export function weekSessions(entries = []) {
  const sessions = entries.flatMap((e, courseIdx) =>
    e.slots
      .filter((slot) => slot.group)
      .flatMap((slot) =>
        slot.group.sessions.map((s) => ({
          day: s.day,
          startTime: s.startTime,
          endTime: s.endTime,
          room: s.room,
          code: e.course.code,
          name: e.course.name,
          type: slot.type,
          color: courseIdx % 5,
          tag: `${TYPE_SHORT[slot.type]} ${slot.group.groupNumber}`,
        }))
      )
  );
  return sessions.map((s) => {
    const other = sessions.find((o) => o !== s && (o.code !== s.code || o.type !== s.type) && overlap(s, o));
    return other ? { ...s, clashWith: `${other.code} ${other.tag}` } : s;
  });
}

/* ------------------------------------------------------------------ review list */

const KIND = {
  missing_mandatory: { label: 'Missing mandatory course', icon: 'book', fix: 'draft' },
  missing_slot: { label: 'Missing groups', icon: 'layers', fix: 'assign' },
  prerequisite: { label: 'Prerequisite', icon: 'grad', fix: 'draft' },
  unpublished: { label: 'Not published', icon: 'eyeOff', fix: 'offerings' },
  clash: { label: 'Clash', icon: 'clock', fix: 'assign' },
  over_capacity: { label: 'Group full', icon: 'users', fix: 'assign' },
  credit_hours: { label: 'Too many hours', icon: 'alert', fix: 'draft' },
};

const SHORT_DAY = Object.fromEntries(DAYS.map((d) => [d, d.slice(0, 3)]));
const cap = (text) => text.charAt(0).toUpperCase() + text.slice(1);
const joinOr = (list) => (list.length < 2 ? list.join('') : `${list.slice(0, -1).join(', ')} or ${list[list.length - 1]}`);

/** The backend's message as one plain sentence: "CSEN 703 Lecture 2 clashes with MATH 501 Tutorial 4 (Wed 08:15)". */
function plain(issue) {
  let m = issue.message
    .replace(/\b(lecture|tutorial|lab) (\d+)/g, (_, t, n) => `${cap(t)} ${n}`)
    .replace(/\((\w+) (\d\d:\d\d)-\d\d:\d\d\)/, (all, day, time) => (SHORT_DAY[day] ? `(${SHORT_DAY[day]} ${time})` : all));
  if (issue.type === 'unpublished') m = m.replace(/^(.+): the course offering is not published$/, '$1 is not published yet');
  if (issue.type === 'credit_hours') m = m.replace(/ for this student$/, '');
  return cap(m);
}

/** Validation issues -> rows. Missing groups of one course become one row ("CSEN 503 has no lecture or tutorial chosen"). */
function fixRows(issues) {
  const rows = [];
  const missingByCourse = new Map();
  for (const issue of issues) {
    const missing = issue.type === 'missing_slot' && /^(.+): no (lecture|tutorial|lab) group is chosen$/.exec(issue.message);
    if (missing) {
      const code = missing[1];
      if (!missingByCourse.has(code)) {
        const row = { key: `missing-${code}`, type: 'missing_slot', types: [] };
        missingByCourse.set(code, row);
        rows.push(row);
      }
      missingByCourse.get(code).types.push(missing[2]);
      continue;
    }
    rows.push({ key: `${issue.type}-${issue.message}`, type: issue.type, text: plain(issue) });
  }
  missingByCourse.forEach((row, code) => {
    row.text = `${code} has no ${joinOr(row.types)} chosen`;
  });
  return rows.map((r) => ({ ...r, kind: KIND[r.type]?.label ?? 'Problem', icon: KIND[r.type]?.icon ?? 'alert', fix: KIND[r.type]?.fix ?? 'draft' }));
}

/** Processing blockers (+ the student's blocking step when it says something else) -> rows. */
function waitRows(blockers, blockingStep) {
  const rows = blockers.map((b, i) => ({
    key: `blocker-${i}`,
    type: b.type,
    text: cap(b.message),
    kind: b.type === 'slot_change' ? 'Waiting · slot-change request' : /not paid/.test(b.message) ? 'Waiting · payment' : 'Waiting · extra-hours approval',
    icon: 'clock',
    fix: b.type === 'slot_change' ? 'slotChanges' : 'extraHours',
  }));
  // The workflow's blocking step, unless it is about something the page already shows (the draft, groups, the
  // ready / process steps) or one of the requests above.
  const covered =
    /draft|group|ready|process/i.test(blockingStep ?? '') ||
    (/slot.?change/i.test(blockingStep ?? '') && blockers.some((b) => b.type === 'slot_change')) ||
    (/extra.?hours|pay/i.test(blockingStep ?? '') && blockers.some((b) => b.type === 'extra_hours'));
  if (blockingStep && !covered) rows.push({ key: 'blocking-step', type: 'step', text: cap(blockingStep), kind: 'Waiting · next step', icon: 'clock', fix: 'profile' });
  return rows;
}

function FixButton({ fix, links }) {
  const target = {
    draft: { label: 'Choose courses', to: links.draft },
    assign: { label: 'Assign groups', to: links.assign },
    offerings: { label: 'Course offerings', to: null, why: 'Only the admin can publish an offering (Course offerings)' },
    slotChanges: { label: 'Open request', to: links.slotChanges },
    extraHours: { label: 'Open request', to: links.extraHours },
    profile: { label: 'Student profile', to: links.profile },
  }[fix];
  if (!target.to) {
    return (
      <Button size="sm" variant="secondary" className="m09-sd-fix" disabled title={target.why}>
        {target.label}
      </Button>
    );
  }
  return (
    <Button size="sm" variant="secondary" className="m09-sd-fix" as={Link} to={target.to}>
      {target.label}
    </Button>
  );
}

function Group({ title, tone, rows, links, note, noteFor }) {
  if (!rows.length) return null;
  const noteAt = rows.findIndex(noteFor);
  return (
    <section className="m09-sd-group" aria-label={`${title}, ${rows.length}`}>
      <h3 className="m09-sd-group__title">
        {title}
        <span className={`m09-sd-pill is-${tone}`}>{rows.length}</span>
      </h3>
      <ul className="m09-sd-rows">
        {rows.map((r, i) => (
          <li key={r.key} className="m09-sd-row">
            <span className={`m09-sd-tile is-${tone}`} aria-hidden="true">
              <Icon name={r.icon} size={18} />
            </span>
            <span className="m09-sd-row__text">
              <strong>{r.text}</strong>
              <span className="m09-sd-row__kind">{r.kind}</span>
              {note && i === noteAt && <span className="m09-sd-row__note">{note}</span>}
            </span>
            <FixButton fix={r.fix} links={links} />
          </li>
        ))}
      </ul>
    </section>
  );
}

/**
 * "Before it can be marked ready / processed". Hidden by the page once the schedule is processed.
 * links: { draft, assign, slotChanges, extraHours, profile }
 */
export function ReviewList({ schedule, links }) {
  const v = schedule.validation;
  const goal = schedule.status === 'draft' ? 'marked ready' : 'processed';
  const fixes = fixRows(v.issues);
  const waits = waitRows(v.blockers, schedule.student?.workflow?.blockingStep);
  // "Approved extra hours are not counted yet..." only matters next to an hours problem or an extra-hours request
  const note = v.notes?.[0];
  const isHours = (r) => r.type === 'credit_hours' || r.type === 'extra_hours';
  const noteInFixes = fixes.some(isHours);

  return (
    <section className="m09-sd-section" aria-labelledby="m09-sd-review">
      <div className="m09-sd-section__head">
        <h2 id="m09-sd-review" className="m09-sd-h2">{`Before it can be ${goal}`}</h2>
        <span className="m09-sd-muted">{`Updated ${formatDateTime(schedule.updatedAt)}`}</span>
      </div>
      {fixes.length === 0 && waits.length === 0 ? (
        <p className="m09-sd-ok">
          <Icon name="checkCircle" size={18} />
          {`Nothing to fix. Ready to be ${goal === 'marked ready' ? 'marked ready for student review' : 'processed'}.`}
        </p>
      ) : (
        <>
          <Group title="You can fix" tone="danger" rows={fixes} links={links} note={note} noteFor={isHours} />
          <Group title="Waiting on others" tone="warning" rows={waits} links={links} note={noteInFixes ? null : note} noteFor={isHours} />
        </>
      )}
    </section>
  );
}

/** How many rows ReviewList shows (for the disabled buttons' "Fix the n items" title). */
export function reviewCounts(schedule) {
  const v = schedule.validation;
  return { fix: fixRows(v.issues).length, wait: waitRows(v.blockers, schedule.student?.workflow?.blockingStep).length };
}
