import { Modal } from '../../../components/ui';
import '../new-offering.css';

/**
 * MODULE 7's pop-up: the team's <Modal>, optionally wider, with three parts that never overlap:
 *   top (optional, e.g. a stepper) and the header stay at the top · the content scrolls in the middle ·
 *   the footer (the buttons) is a solid bar below the scroll area. The pop-up is never taller than the screen.
 *   <M7Modal open title="..." description="..." width={860} top={<Stepper />} footer={<buttons/>} onClose={close}>...</M7Modal>
 */
export default function M7Modal({ footer, top, children, ...props }) {
  return (
    <Modal {...props} className="m07-modal">
      {top}
      <div className="m07-modal__scroll">{children}</div>
      {footer && <div className="m07-modal__foot">{footer}</div>}
    </Modal>
  );
}
