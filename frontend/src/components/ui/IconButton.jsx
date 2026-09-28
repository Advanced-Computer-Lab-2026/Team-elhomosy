import { forwardRef } from "react";
import Icon from "./Icon";
import cx from "./cx";

/** 30px icon-only button. `label` is required: it is the tooltip and the screen-reader name. */
const IconButton = forwardRef(function IconButton({ icon, label, tone = "default", size = 16, as, className, ...rest }, ref) {
  const Component = as ?? (rest.href ? "a" : "button");
  return (
    <Component
      ref={ref}
      type={Component === "button" ? "button" : undefined}
      aria-label={label}
      title={label}
      className={cx("ot-iconbtn", tone === "danger" && "ot-iconbtn--danger", className)}
      {...rest}
    >
      <Icon name={icon} size={size} />
    </Component>
  );
});

export default IconButton;
