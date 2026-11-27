import { Link } from 'react-router-dom';
import { Button, Modal } from '../../../components/ui';
import { NAV_BY_ROLE } from '../../../config/navigation';
import { NOTIFICATION_TYPES as T } from '../../../constants/enums';
import '../notifications.css';

/**
 * Pop-up with the full content of one notification (req 5). Opening it never leaves the page.
 * notification: { type, title, message, details?, sender?, link?, createdAt, isRead, readAt } · icon: Icon name for its type
 *
 * Layout (no boxes): a small category label above the title; the text (a greeting, a lead sentence, paragraphs, lists,
 * and a "Note from …" shown as a quote with a teal rule); then the facts as label-left rows (Sent by, Received, Read),
 * like the decision pages; then Close and, when the notification points to a page, "Go to <that page>".
 */
const longDate = (d) =>
  new Date(d).toLocaleString('en-GB', { weekday: 'long', day: 'numeric', month: 'long', year: 'numeric', hour: '2-digit', minute: '2-digit' });
const shortDate = (d) => new Date(d).toLocaleString('en-GB', { day: 'numeric', month: 'short', hour: '2-digit', minute: '2-digit' });

// Sidebar page names by path, e.g. '/preferences' -> 'Preferences', for the "Go to …" button.
const PAGE_NAMES = Object.fromEntries(
  Object.values(NAV_BY_ROLE)
    .flat()
    .filter((item) => item.to)
    .map((item) => [item.to, item.label])
);
const pageName = (link) => {
  const path = String(link).split('?')[0]; // a link may carry ?open=…
  if (/^\/(advising-students|students)\/[^/]+\/(graduation-plan|exit-exam)$/.test(path)) return 'Graduation plan and exit exam';
  return PAGE_NAMES[path] ?? (link === '/profile' ? 'My profile' : null);
};

// The small label above the title: what kind of notification this is
const CATEGORY = {
  [T.PASSWORD_CHANGED]: 'Account',
  [T.ADVISOR_ASSIGNED]: 'Advisor',
  [T.SLOT_CHANGE_SUBMITTED]: 'Slot change',
  [T.SLOT_CHANGE_WITHDRAWN]: 'Slot change',
  [T.SLOT_CHANGE_DECIDED]: 'Slot change',
  [T.SWAP_REQUEST_OPEN]: 'Group swap',
  [T.SWAP_COMPLETED]: 'Group swap',
  [T.SCHEDULE_READY]: 'Schedule',
  [T.SCHEDULE_READY_FOR_REVIEW]: 'Schedule',
  [T.SCHEDULE_PROCESSED]: 'Schedule',
  [T.SCHEDULE_REOPENED]: 'Schedule',
  [T.EXTRA_HOURS_DECIDED]: 'Extra hours',
  [T.EXTRA_HOURS_REQUESTED]: 'Extra hours',
  [T.PAYMENT_COMPLETED]: 'Payment',
  [T.DEFERRED_CHARGE_ADDED]: 'Payment',
  [T.REFUND_ISSUED]: 'Payment',
  [T.FINANCIAL_REVERSAL_REQUESTED]: 'Payment',
  [T.GRADUATION_PLAN_SUBMITTED]: 'Graduation plan',
  [T.GRADUATION_PLAN_DECIDED]: 'Graduation plan',
  [T.EXIT_EXAM_REQUESTED]: 'Exit exam',
  [T.EXIT_EXAM_DECIDED]: 'Exit exam',
  [T.MANDATORY_REMOVAL_REQUESTED]: 'Course removal',
  [T.MANDATORY_REMOVAL_DECIDED]: 'Course removal',
  [T.PROBATION_WARNING]: 'Probation',
  [T.ADVISING_DEADLINE_REMINDER]: 'Reminder',
};

/**
 * The notification's text as blocks: paragraphs split on blank lines. A first line like "Hi Salma," is the greeting; a
 * block whose lines all start with "•" (or "-") is a list; "Note from <name>: <text>" is a quote; the first plain
 * paragraph is the lead sentence.
 */
function Body({ text }) {
  const blocks = String(text ?? '')
    .split(/\n\s*\n/)
    .map((b) => b.trim())
    .filter(Boolean);
  let leadDone = false;
  return (
    <div className="m02-nt-body">
      {blocks.map((b, i) => {
        const lines = b.split('\n').map((l) => l.trim());
        // a block that mixes lines and bullets ("You can choose:" then the bullets) becomes a paragraph and a list
        if (lines.some((l) => /^[•\-*]\s+/.test(l))) {
          const parts = [];
          lines.forEach((l) => {
            const bullet = /^[•\-*]\s+/.test(l);
            const last = parts[parts.length - 1];
            if (last && last.bullet === bullet) last.lines.push(l);
            else parts.push({ bullet, lines: [l] });
          });
          return parts.map((part, k) =>
            part.bullet ? (
              <ul key={`${i}-${k}`}>
                {part.lines.map((l, j) => (
                  <li key={j}>{l.replace(/^[•\-*]\s+/, '')}</li>
                ))}
              </ul>
            ) : (
              <p key={`${i}-${k}`}>{part.lines.join(' ')}</p>
            )
          );
        }
        const note = b.match(/^Note from ([^:\n]+):\s*([\s\S]+)$/i);
        if (note) {
          return (
            <blockquote key={i} className="m02-nt-quote">
              <span className="m02-nt-quote__label">Note from {note[1]}</span>
              <p>{note[2].trim()}</p>
            </blockquote>
          );
        }
        if (i === 0 && /^(hi|hello|dear).{0,60},$/i.test(b)) {
          return (
            <p key={i} className="is-greeting">
              {b}
            </p>
          );
        }
        const lead = !leadDone;
        leadDone = true;
        return (
          <p key={i} className={lead ? 'is-lead' : undefined}>
            {b}
          </p>
        );
      })}
    </div>
  );
}

// Exit-exam and graduation-plan notifications about a student always open that student's Graduation plan and exit exam
// page, whatever link they were saved with (older ones pointed at Academic history or the old exit-exam page).
const PLAN_TYPES = [T.EXIT_EXAM_REQUESTED, T.EXIT_EXAM_DECIDED, T.GRADUATION_PLAN_SUBMITTED, T.GRADUATION_PLAN_DECIDED];
function targetOf(n) {
  const m = n.link && PLAN_TYPES.includes(n.type) ? /^\/(advising-students|students)\/([^/?]+)/.exec(n.link) : null;
  return m ? `/${m[1]}/${m[2]}/graduation-plan` : n.link;
}

export default function NotificationModal({ notification: n, icon = 'bell', onClose }) {
  if (!n) return null;
  const sender = n.sender || 'GUC Scheduling';
  const link = targetOf(n);
  const goTo = link ? pageName(link) : null;
  const category = CATEGORY[n.type];

  return (
    <Modal
      open
      onClose={onClose}
      title={
        <>
          {category && <span className="m02-nt-eyebrow">{category}</span>}
          {n.title}
        </>
      }
      icon={icon}
      width={620}
      footer={
        <>
          <Button variant="ghost" onClick={onClose}>
            Close
          </Button>
          {link && (
            <Button as={Link} to={link} variant="primary" iconRight="arrowRight" onClick={onClose}>
              {goTo ? `Go to ${goTo}` : 'Open page'}
            </Button>
          )}
        </>
      }
    >
      <Body text={n.details || n.message} />
      <dl className="m02-nt-facts">
        <dt>Sent by</dt>
        <dd>{sender}</dd>
        <dt>Received</dt>
        <dd>{longDate(n.createdAt)}</dd>
        <dt>Read</dt>
        <dd>{n.readAt ? shortDate(n.readAt) : 'Just now'}</dd>
      </dl>
    </Modal>
  );
}
