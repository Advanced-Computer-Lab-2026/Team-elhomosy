import { Link } from "react-router-dom";
import Icon from "./Icon";
import cx from "./cx";
import "./flowsteps.css";

/**
 * One compact line of numbered steps for a flow that spans several pages ("1 Templates → 2 Study groups → ...").
 * No card around it; it sits right under the PageHeader and wraps on a phone.
 *
 * steps:   [{ label, to? }]  a step with `to` is a link; one without it is plain text (e.g. the outcome)
 * current: index of the step this page is (bold, primary). Earlier steps are "done" (muted, with a check),
 *          later steps are "next" (muted, numbered).
 * label:   accessible name of the list (default "Steps")
 */
export default function FlowSteps({ steps = [], current = 0, label = "Steps", className }) {
  return (
    <nav className={cx("ot-flow", className)} aria-label={label}>
      <ol className="ot-flow__list">
        {steps.map((s, i) => {
          const state = i < current ? "done" : i === current ? "current" : "next";
          const marker = (
            <span className="ot-flow__num" aria-hidden="true">
              {state === "done" ? <Icon name="check" size={12} /> : i + 1}
            </span>
          );
          const body = (
            <>
              {marker}
              <span className="ot-flow__label">{s.label}</span>
              {state === "done" && <span className="ot-sr-only"> (done)</span>}
            </>
          );
          return (
            <li key={s.label} className={cx("ot-flow__step", `is-${state}`)}>
              {i > 0 && <Icon name="chevRight" size={14} className="ot-flow__sep" aria-hidden="true" />}
              {s.to ? (
                <Link to={s.to} className="ot-flow__item" aria-current={state === "current" ? "step" : undefined}>
                  {body}
                </Link>
              ) : (
                <span className="ot-flow__item" aria-current={state === "current" ? "step" : undefined}>
                  {body}
                </span>
              )}
            </li>
          );
        })}
      </ol>
    </nav>
  );
}
