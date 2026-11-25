import { Link } from 'react-router-dom';
import { Button, Modal } from '../../../components/ui';
import { NAV_BY_ROLE } from '../../../config/navigation';
import '../notifications.css';

/**
 * Pop-up with the full content of one notification (req 5). Opening it never leaves the page.
 * notification: { title, message, details?, sender?, link?, createdAt, isRead, readAt } · icon: Icon name for its type
 * Each fact is shown once: who sent it and when under the title, the text, then "Read …" in the footer.
 * It closes with "Close", the × (or Escape / a click outside). When the notification points to a page, the footer
 * also offers "Go to <that page>" (the page's name as the sidebar shows it).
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
const pageName = (link) => PAGE_NAMES[link] ?? (link === '/profile' ? 'My profile' : null);

export default function NotificationModal({ notification: n, icon = 'bell', onClose }) {
  if (!n) return null;
  const sender = n.sender || 'GUC Scheduling';
  const goTo = n.link ? pageName(n.link) : null;

  return (
    <Modal
      open
      onClose={onClose}
      title={n.title}
      icon={icon}
      description={`From ${sender} · ${longDate(n.createdAt)}`}
      width={640}
      footer={
        <div className="m02-nt-foot">
          <span className="m02-nt-foot__read">{n.readAt ? `Read ${shortDate(n.readAt)}` : 'Read now'}</span>
          {/* As the app's other view-only pop-ups (receipt, course details): a ghost "Close", the action last */}
          <span className="m02-nt-foot__actions">
            <Button variant="ghost" onClick={onClose}>
              Close
            </Button>
            {n.link && (
              <Button as={Link} to={n.link} variant="primary" iconRight="arrowRight" onClick={onClose}>
                {goTo ? `Go to ${goTo}` : 'Open page'}
              </Button>
            )}
          </span>
        </div>
      }
    >
      <div className="m02-nt-body">{n.details || n.message}</div>
    </Modal>
  );
}
