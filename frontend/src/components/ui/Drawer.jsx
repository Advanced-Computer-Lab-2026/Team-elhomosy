import { useId } from "react";
import { createPortal } from "react-dom";
import IconButton from "./IconButton";
import ReqChip from "./ReqChip";
import useOverlay from "./useOverlay";

/**
 * Slides in from the right for create/edit forms, keeping the list visible behind.
 * Same drawer for create and edit; only the title changes.
 * Footer: destructive action left, Cancel + Save right.
 */
export default function Drawer({ open, onClose, title, description, req, footer, children }) {
  const panelRef = useOverlay(open, onClose);
  const titleId = useId();
  if (!open) return null;

  return createPortal(
    <div className="ot-overlay ot-drawerwrap" onMouseDown={(e) => e.target === e.currentTarget && onClose?.()}>
      <aside ref={panelRef} className="ot-drawer" role="dialog" aria-modal="true" aria-labelledby={titleId} tabIndex={-1}>
        <div className="ot-modal__head">
          <div style={{ flex: 1 }}>
            <h2 className="ot-modal__title" id={titleId} style={{ fontSize: 20 }}>
              {title}
            </h2>
            {description && <div className="ot-modal__desc">{description}</div>}
          </div>
          {req && <ReqChip req={req} />}
          {/* always the x at the top right, as in Modal; a form's footer keeps its Cancel */}
          <IconButton icon="x" label="Close" onClick={onClose} />
        </div>
        <div className="ot-drawer__body">{children}</div>
        {footer && <div className="ot-drawer__foot">{footer}</div>}
      </aside>
    </div>,
    document.body
  );
}
