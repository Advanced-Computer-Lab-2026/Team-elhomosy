import { useEffect, useState } from "react";
import { createPortal } from "react-dom";
import PageHeader from "./PageHeader";
import Stepper from "./Stepper";

/**
 * A full page for a task that collects new information (create an offering, add groups, choose groups...),
 * opened from a list without leaving it. It replaces the content area (the sidebar stays), shows a breadcrumb back
 * to the list, optional steps, and the buttons at the bottom. Escape or the breadcrumb goes back.
 * Use it instead of a long pop-up: pop-ups are only for short confirmations (see .claude/skills/guc-ui).
 *
 * <FullPage open={open} onClose={close} parent="Course offerings" title="New offering" steps={["Course", "Groups"]}
 *           step={0} footer={<><Button variant="ghost" onClick={close}>Cancel</Button><Button variant="primary">Save</Button></>}>
 *   …form…
 * </FullPage>
 *
 * `description` and `width` are accepted so a <Modal> can be swapped for a <FullPage> without other changes.
 */
export default function FullPage({ open, onClose, title, description, parent = "Back", steps, step = 0, footer, children }) {
  const [host, setHost] = useState(null);

  useEffect(() => {
    if (!open) return undefined;
    const main = document.getElementById("main");
    if (!main) return undefined;
    const before = main.scrollTop;
    main.scrollTop = 0;
    main.classList.add("ot-shell__main--covered");
    setHost(main);
    const onKey = (e) => e.key === "Escape" && !document.querySelector(".ot-overlay") && onClose?.();
    window.addEventListener("keydown", onKey);
    return () => {
      window.removeEventListener("keydown", onKey);
      main.classList.remove("ot-shell__main--covered");
      main.scrollTop = before;
    };
  }, [open, onClose]);

  if (!open || !host) return null;
  return createPortal(
    <div className="ot-fullpage" role="region" aria-label={typeof title === "string" ? title : undefined}>
      <div className="ot-fullpage__inner">
        <nav className="ot-crumbs" aria-label="Breadcrumb">
          <button type="button" className="ot-crumbs__back" onClick={onClose}>
            {parent}
          </button>
          <span aria-hidden="true">/</span>
          <span aria-current="page">{title}</span>
        </nav>
        <PageHeader title={title} subtitle={description} showBell={false} />
        {steps?.length > 0 && <Stepper steps={steps} current={step} />}
        <div className="ot-fullpage__body">{children}</div>
        {footer && <div className="ot-steppage__foot ot-fullpage__foot">{footer}</div>}
      </div>
    </div>,
    host
  );
}
