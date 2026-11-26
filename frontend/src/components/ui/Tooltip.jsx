import { cloneElement, useId, useState } from "react";
import cx from "./cx";

/**
 * A short text that explains a control, shown on hover AND on keyboard focus, linked with aria-describedby.
 * Esc hides it until the pointer / focus leaves (WCAG 1.4.13). Wrap ONE focusable element:
 *   <Tooltip text="Blocked: 1 slot-change request pending"><Button aria-disabled="true">Process schedule</Button></Tooltip>
 * A blocked action stays focusable (aria-disabled, not the native `disabled`), so keyboard users can read why.
 * text: the tip (nothing is added when empty) · align: "center" (default) | "start" (left edges line up) | "end" (right edges line up) · placement: "top" | "bottom"
 */
export default function Tooltip({ text, align = "center", placement = "top", children }) {
  const id = useId();
  const [hidden, setHidden] = useState(false);
  if (!text) return children;
  const reset = () => setHidden(false);
  return (
    // the wrapper only listens for Esc and pointer / focus leaving; the child stays the interactive element
    // eslint-disable-next-line jsx-a11y/no-static-element-interactions
    <span
      className={cx("ot-tip", `ot-tip--${align}`, `ot-tip--${placement}`, hidden && "is-hidden")}
      onKeyDown={(e) => e.key === "Escape" && setHidden(true)}
      onMouseLeave={reset}
      onBlur={reset}
    >
      {cloneElement(children, { "aria-describedby": [children.props["aria-describedby"], id].filter(Boolean).join(" ") })}
      <span role="tooltip" id={id} className="ot-tip__bubble">
        {text}
      </span>
    </span>
  );
}
