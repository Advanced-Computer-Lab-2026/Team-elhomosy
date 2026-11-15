import { Modal } from '../../../components/ui';

/**
 * MODULE 7's pop-up: the team's <Modal>, optionally wider, with the buttons PINNED at the bottom while the
 * content scrolls (long forms like Add groups or Copy from another term stay easy to finish).
 *   <M7Modal open title="..." description="..." width={860} footer={<buttons/>} onClose={close}>...</M7Modal>
 */
export default function M7Modal({ footer, children, ...props }) {
  return (
    <Modal {...props}>
      {children}
      {footer && (
        <div className="ot-row" style={{ position: 'sticky', bottom: 0, zIndex: 1, background: 'var(--surface)', padding: '14px 0 4px', borderTop: '1px solid var(--border)', justifyContent: 'flex-end', gap: 8, flexWrap: 'wrap' }}>
          {footer}
        </div>
      )}
    </Modal>
  );
}