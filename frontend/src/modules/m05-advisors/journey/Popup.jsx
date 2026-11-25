import { Link } from 'react-router-dom';
import { Button, Icon, Modal } from '../../../components/ui';
import './popup.css';

/**
 * ONE pop-up design for the schedule journey's small lists (Extra-hours requests, Removal requests, Preferences):
 * 520px, title + muted subtitle, × (the shared Modal), dividers under the header and above the footer;
 * the body is a list box that scrolls inside (60vh), never the page; footer: an optional link left, "Close" right.
 *   <Popup open title subtitle link={{ to, label }} onClose>{<PopupList>…</PopupList> | <PopupEmpty …/>}</Popup>
 */
export function Popup({ open, onClose, title, subtitle, link, children }) {
  return (
    <Modal
      open={open}
      onClose={onClose}
      title={title}
      description={subtitle}
      width={520}
      className="m05-pop"
      footer={
        <>
          {link ? (
            <Link className="m05-pop__link" to={link.to}>
              {link.label}
            </Link>
          ) : (
            <span />
          )}
          <Button variant="secondary" onClick={onClose}>
            Close
          </Button>
        </>
      }
    >
      <div className="m05-pop__body">{children}</div>
    </Modal>
  );
}

/** The list box: one row per item. */
export function PopupList({ children, label }) {
  return (
    <ul className="m05-pop__list" aria-label={label}>
      {children}
    </ul>
  );
}

/** One row: title (600) + a muted line (+ an italic note) on the left; the status chip and an action on the right. */
export function PopupRow({ title, sub, note, chip, action }) {
  return (
    <li className="m05-pop__row">
      <span className="m05-pop__main">
        <strong>{title}</strong>
        {sub && <span className="m05-pop__sub">{sub}</span>}
        {note && <em className="m05-pop__note">{note}</em>}
      </span>
      <span className="m05-pop__side">
        {chip}
        {action}
      </span>
    </li>
  );
}

/** Nothing to list: a small icon, one line, one muted line (no big blank area). */
export function PopupEmpty({ icon = 'inArrow', title, text }) {
  return (
    <div className="m05-pop__empty">
      <span className="m05-pop__emptyicon" aria-hidden="true">
        <Icon name={icon} size={18} />
      </span>
      <strong>{title}</strong>
      {text && <span>{text}</span>}
    </div>
  );
}
