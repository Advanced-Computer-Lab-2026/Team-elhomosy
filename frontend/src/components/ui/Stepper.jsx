import { Fragment } from "react";
import Icon from "./Icon";
import cx from "./cx";

/**
 * Step milestones for a page that collects new information in several parts
 * (e.g. Courses → Hours → Review). Put it at the top of the page and Back / Next / Submit in an
 * <div className="ot-steppage__foot"> at the bottom.
 *
 * <Stepper steps={["Courses", "Hours", "Review"]} current={1} />
 */
export default function Stepper({ steps = [], current = 0, label = "Progress" }) {
  return (
    <ol className="ot-stepper" aria-label={label}>
      {steps.map((s, i) => {
        const done = i < current;
        return (
          <Fragment key={s}>
            {i > 0 && <li aria-hidden="true" className={cx("ot-step__line", done || i === current ? "ot-step__line--done" : "")} />}
            <li className={cx("ot-step", done && "ot-step--done", i === current && "ot-step--current")} aria-current={i === current ? "step" : undefined}>
              <span className="ot-step__dot">{done ? <Icon name="check" size={14} strokeWidth={2.4} /> : i + 1}</span>
              <span>{s}</span>
            </li>
          </Fragment>
        );
      })}
    </ol>
  );
}
