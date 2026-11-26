import { useId } from "react";
import { createPortal } from "react-dom";
import Icon from "./Icon";
import IconButton from "./IconButton";
import ReqChip from "./ReqChip";
import Button from "./Button";
import useOverlay from "./useOverlay";

/**
 * Centred dialog for short tasks (CSV import) and confirmations.
 * Longer forms (more than ~4 fields) go in a <Drawer>.
 * Closes on Escape, backdrop click and the x (the x is shown only when there is no footer: a footer already has Close / Cancel).
 */
// className (optional): an extra class on the dialog panel, for a page's own layout of it.
export default function Modal({ open, onClose, title, description, icon, req, footer, width, className, children }) {
  const panelRef = useOverlay(open, onClose);
  const titleId = useId();
  if (!open) return null;

  return createPortal(
    <div className="ot-overlay" onMouseDown={(e) => e.target === e.currentTarget && onClose?.()}>
      <div
        ref={panelRef}
        className={className ? `ot-modal ${className}` : "ot-modal"}
        role="dialog"
        aria-modal="true"
        aria-labelledby={titleId}
        tabIndex={-1}
        style={width ? { maxWidth: width } : undefined}
      >
        <div className="ot-modal__head">
          {icon && (
            <span className="ot-cardhead__icon" style={{ width: 40, height: 40, borderRadius: "50%" }}>
              <Icon name={icon} size={18} />
            </span>
          )}
          <div style={{ flex: 1 }}>
            <h2 className="ot-modal__title" id={titleId}>
              {title}
            </h2>
            {description && <div className="ot-modal__desc">{description}</div>}
          </div>
          {req && <ReqChip req={req} />}
          {/* with a footer (Close / Cancel) the x would be a second way to do the same thing, so it is left out */}
          {!footer && <IconButton icon="x" label="Close" onClick={onClose} />}
        </div>
        {children}
        {footer && <div className="ot-modal__foot">{footer}</div>}
      </div>
    </div>,
    document.body
  );
}

/**
 * Confirmation before anything destructive (delete course, remove advisor, deactivate account).
 * confirmLabel should name the action: "Delete course", not "OK".
 */
export function ConfirmDialog({ open, onClose, onConfirm, title, children, confirmLabel = "Confirm", tone = "danger", loading = false }) {
  return (
    <Modal
      open={open}
      onClose={onClose}
      title={title}
      icon={tone === "danger" ? "alert" : "info"}
      width={440}
      footer={
        <>
          <Button variant="ghost" onClick={onClose}>
            Cancel
          </Button>
          <Button variant={tone === "danger" ? "danger" : "primary"} icon={tone === "danger" ? "trash" : "check"} loading={loading} onClick={onConfirm}>
            {confirmLabel}
          </Button>
        </>
      }
    >
      {children && <div style={{ fontSize: 14, color: "var(--muted)" }}>{children}</div>}
    </Modal>
  );
}
