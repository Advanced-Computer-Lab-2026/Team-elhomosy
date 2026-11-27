import { Link } from 'react-router-dom';
import { Icon } from '../../../components/ui';
import { DAYS } from '../../../constants/enums';
import { TYPE_SHORT } from '../../m08-templates/schedule';
import { formatDateTime } from '../removalRequests';

/**
 * MODULE 9 (reqs 79-82): the parts of the advising schedule details page inside its one card.
 *   weekSessions()  the chosen groups for Module 8's WeekGrid, tagged "LEC 1" and marked where they clash
 *   ReviewList      "Before it can be marked ready / processed": the validation issues (79) and the processing
 *                   blockers (81) as YOU CAN FIX and WAITING ON OTHERS, one plain sentence per row; the whole row is
 *                   the link to where it is fixed (a row with no destination is plain text)
 */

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
          // staff: a course added with extra hours says so under its name (the student doesn't see it until it is settled)
          ...(e.extraHours && e.extraHours.state !== 'active' && {
            note: e.extraHours.state === 'gone' ? `Extra hours revoked · ${e.extraHours.reference ?? ''}`.trim() : `Pending extra hours · ${e.extraHours.reference ?? ''}`.trim(),
          }),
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
  no_courses: { label: 'No courses', icon: 'book', fix: 'draft' },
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

/** The course code at the start of an issue's message ("CSEN 503: the course offering is not published" -> "CSEN 503"). */
const codeOfIssue = (issue) => /^(.+?): /.exec(issue.message)?.[1] ?? null;

/** The codes whose offering is not published (the schedule can't wait on anything the advisor does for them). */
const unpublishedCodes = (issues) => new Set(issues.filter((i) => i.type === 'unpublished').map(codeOfIssue).filter(Boolean));

/**
 * Validation issues -> rows. Missing groups of one course become one row ("CSEN 503 has no lecture or tutorial chosen").
 * Not-published issues are not here (they are a wait, see unpublishedRows), and neither is the missing-groups row of such a course:
 * it is only a consequence of the same problem. What blocks Ready / Process is NOT decided here (validation is unchanged).
 */
function fixRows(issues) {
  const rows = [];
  const missingByCourse = new Map();
  const unpublished = unpublishedCodes(issues);
  for (const issue of issues) {
    if (issue.type === 'unpublished') continue;
    if (issue.type === 'missing_slot' && unpublished.has(codeOfIssue(issue))) continue;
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
  return rows.map((r) => ({
    ...r,
    kind: [KIND[r.type]?.label ?? 'Problem', actionFor(r)].filter(Boolean).join(' · '), // the label, then what to do about it
    icon: KIND[r.type]?.icon ?? 'alert',
    fix: KIND[r.type]?.fix ?? 'draft',
    cta: CTA[KIND[r.type]?.fix ?? 'draft'] ?? null,
  }));
}

/** Where a row opens, for screen readers (nothing is written on the row itself: the arrow is enough). */
const CTA = { draft: 'Open Choose courses', assign: 'Open Assign groups' };
const DEST_LABEL = { ...CTA, slotChanges: 'Open the slot change request', extraHours: 'Open the extra hours request', profile: 'Open the student profile', removals: 'Open the removal request' };

/** One short line saying what to do about a problem that is fixed in the draft. */
function actionFor(r) {
  switch (r.type) {
    case 'prerequisite': {
      const m = /^(.+?) needs (.+?), which the student has not passed/.exec(r.text ?? '');
      return m ? `Remove ${m[1]} from the draft, or the student must pass ${m[2]} first.` : 'Remove the course from the draft, or the student must pass its prerequisite first.';
    }
    case 'clash':
      return 'Choose a different group for one of the two courses.';
    case 'missing_slot':
      return 'Choose the missing group.';
    case 'over_capacity':
      return 'Choose a group that still has seats.';
    case 'credit_hours':
      return 'Remove a course from the draft.';
    case 'missing_mandatory':
      return 'Add it to the draft, or request its removal.';
    case 'no_courses':
      return 'Add at least one course.';
    default:
      return '';
  }
}

/** Courses whose offering is not published: a wait for everyone (the administrator publishes it, or the advisor removes the course). */
function unpublishedRows(issues = []) {
  return issues
    .filter((i) => i.type === 'unpublished')
    .map((i) => ({
      key: `unpublished-${i.message}`,
      type: 'unpublished',
      text: `${codeOfIssue(i) ?? 'This course'} isn't published yet`,
      kind: 'Waiting for the administrator to publish it, or remove it from the draft',
      icon: 'clock',
      fix: 'draft', // Choose courses: the advisor can remove it there
    }));
}

/**
 * The processing blockers (slot change request, extra hours) as rows, each in the group of the VIEWER:
 *   pending slot change request   the Advisor AND the Coordinator can decide it (req 48) -> "You can fix" for both
 *   pending extra hours request   the Coordinator approves it -> "You can fix" for the coordinator, "Waiting on others" for an advisor
 *   extra hours approved, unpaid  the student -> "Waiting on others" for everyone
 * They block PROCESS only, so a draft (the "marked ready" list) shows none. Removal requests are not blockers and are never listed.
 * Nothing else is a wait: not the workflow's blocking step ("Student is reviewing the schedule", "Advisor must ...").
 */
function blockerRows(blockers = [], { isCoordinator, forProcess }) {
  const fix = [];
  const wait = [];
  if (!forProcess) return { fix, wait };
  blockers.forEach((b, i) => {
    const slot = b.type === 'slot_change';
    const pendingApproval = !slot && !/not paid/.test(b.message);
    const mine = slot || (pendingApproval && isCoordinator); // the viewer decides it (a slot change: either role)
    const row = {
      key: `blocker-${i}`,
      type: b.type,
      text: cap(b.message),
      icon: 'clock',
      fix: slot ? 'slotChanges' : 'extraHours',
      kind: mine
        ? slot
          ? 'Slot change request · your decision'
          : 'Extra hours request · your decision'
        : slot
        ? 'Waiting · slot change request'
        : pendingApproval
        ? 'Waiting · extra hours approval'
        : 'Waiting · payment',
    };
    (mine ? fix : wait).push(row);
  });
  return { fix, wait };
}

/** Where a row leads: { to } (the whole row is a link), or { why } (no destination: the row is plain text). */
function destinationOf(fix, links) {
  const target = {
    draft: { to: links.draft },
    assign: { to: links.assign },
    offerings: { to: null, why: 'Only the admin can publish an offering (Course offerings)' },
    slotChanges: { to: links.slotChanges },
    extraHours: { to: links.extraHours },
    profile: { to: links.profile },
    removals: { to: links.removals },
  }[fix];
  return target ?? { to: null };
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
        {rows.map((r, i) => {
          const { to, why } = destinationOf(r.fix, links);
          const body = (
            <>
              <span className={`m09-sd-tile is-${tone}`} aria-hidden="true">
                <Icon name={r.icon} size={18} />
              </span>
              <span className="m09-sd-row__text">
                <strong>{r.text}</strong>
                <span className="m09-sd-row__kind">{r.kind}</span>
                {note && i === noteAt && <span className="m09-sd-row__note">{note}</span>}
              </span>
              {to && <Icon name="chevRight" size={16} className="m09-sd-row__chev" />}
            </>
          );
          return (
            <li key={r.key} data-type={r.type}>
              {to ? (
                <Link to={to} className="m09-sd-row is-link" aria-label={`${r.cta ?? DEST_LABEL[r.fix] ?? 'Open'}: ${r.text}`}>
                  {body}
                </Link>
              ) : (
                <div className="m09-sd-row" title={why}>
                  {body}
                </div>
              )}
            </li>
          );
        })}
      </ul>
    </section>
  );
}

/**
 * "Before it can be marked ready / processed". Hidden by the page once the schedule is processed.
 * links: { draft, assign, slotChanges, extraHours, profile }
 */
export function ReviewList({ schedule, links, isCoordinator = false }) {
  const v = schedule.validation;
  const goal = schedule.status === 'draft' ? 'marked ready' : 'processed';
  const blockers = blockerRows(v.blockers, { isCoordinator, forProcess: schedule.status !== 'draft' });
  const fixes = [...fixRows(v.issues), ...blockers.fix];
  const waits = [...unpublishedRows(v.issues), ...blockers.wait];
  // "Approved extra hours are not counted yet..." only matters next to an hours problem or an extra hours request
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
          {goal === 'marked ready' ? 'Nothing to fix. Ready to mark ready for student review.' : 'Nothing to fix. Ready to process.'}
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
export function reviewCounts(schedule, isCoordinator = false) {
  const v = schedule.validation;
  // fix = the validation fixes only (the viewer's own request decisions are not counted: they are not what the buttons ask to fix)
  return { fix: fixRows(v.issues).length, wait: unpublishedRows(v.issues).length + blockerRows(v.blockers, { isCoordinator, forProcess: schedule.status !== 'draft' }).wait.length };
}
