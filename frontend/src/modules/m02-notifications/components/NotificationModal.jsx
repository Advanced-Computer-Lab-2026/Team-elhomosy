import { Button, KeyValue, Modal } from '../../../components/ui';

/**
 * Large pop-up with the full content of one notification (req 5). Opening it never leaves the page.
 * notification: { title, message, details?, sender?, createdAt, isRead, readAt } · icon: Icon name for its type
 */
const longDate = (d) =>
  new Date(d).toLocaleString('en-GB', { weekday: 'long', day: 'numeric', month: 'long', year: 'numeric', hour: '2-digit', minute: '2-digit' });

export default function NotificationModal({ notification: n, icon = 'bell', onClose }) {
  if (!n) return null;
  const sender = n.sender || 'GUC Scheduling';

  return (
    <Modal
      open
      onClose={onClose}
      title={n.title}
      icon={icon}
      description={`From ${sender} · ${longDate(n.createdAt)}`}
      width={720}
      footer={
        <Button variant="primary" onClick={onClose}>
          Close
        </Button>
      }
    >
      <div style={{ maxHeight: '55vh', overflowY: 'auto', display: 'flex', flexDirection: 'column', gap: 'var(--space-4)' }}>
        {n.details && (
          <p style={{ margin: 0, font: '600 15px var(--font-sans)', color: 'var(--text)' }}>{n.message}</p>
        )}
        <div style={{ whiteSpace: 'pre-line', font: '400 14px/1.6 var(--font-sans)', color: 'var(--text)' }}>
          {n.details || n.message}
        </div>
      </div>

      <div className="ot-grid ot-grid--3" style={{ borderTop: '1px solid var(--border)', paddingTop: 'var(--space-4)' }}>
        <KeyValue label="From" icon="user" value={sender} />
        <KeyValue label="Received" icon="clock" value={longDate(n.createdAt)} />
        <KeyValue label="Status" icon="checkCircle" value={n.isRead && n.readAt ? `Read on ${longDate(n.readAt)}` : 'Read now'} />
      </div>
    </Modal>
  );
}
