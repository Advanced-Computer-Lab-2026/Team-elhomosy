import { useId } from "react";
import { createPortal } from "react-dom";
import Icon from "./Icon";
import IconButton from "./IconButton";
import ReqChip from "./ReqChip";
import Button from "./Button";
import useOverlay from "./useOverlay";

/**
 * Centred dialog for SHORT confirmations and tiny edits (one or two fields) only.
 * A dialog that needs to scroll is wrong: anything that collects new information gets its own page
 * (with <Stepper> steps if it has several parts). See .claude/skills/guc-ui.
 * Closes on Escape, backdrop click and the x.
 */
export default function Modal({ open, onClose, title, description, icon, req, footer, width, children }) {
  const panelRef = useOverlay(open, onClose);
  const titleId = useId();
  if (!open) return null;

  return createPortal(
    <div className="ot-overlay" onMouseDown={(e) => e.target === e.currentTarget && onClose?.()}>
      <div
        ref={panelRef}
        className="ot-modal"
        role="dialog"
        aria-modal="true"
        aria-labelledby={titleId}
        tabIndex={-1}
        style={width ? { maxWidth: width } : undefined}
      >
        <div className="ot-modal__head">
          {icon && (
            <span className="ot-cardhead__icon ot-modal__icon">
              <Icon name={icon} size={18} />
            </span>
          )}
          <div className="ot-grow">
            <h2 className="ot-modal__title" id={titleId}>
              {title}
            </h2>
            {description && <div className="ot-modal__desc">{description}</div>}
          </div>
          {req && <ReqChip req={req} />}
          <IconButton icon="x" label="Close" onClick={onClose} />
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
      {children && <div className="ot-modal__body">{children}</div>}
    </Modal>
  );
}
