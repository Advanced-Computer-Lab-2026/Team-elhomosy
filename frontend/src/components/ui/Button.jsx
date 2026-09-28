import { forwardRef } from "react";
import Icon from "./Icon";
import cx from "./cx";

/**
 * The one clickable action control.
 * variant: "primary" (one per card) | "secondary" (default) | "ghost" | "danger"
 * size: "md" 36px (page headers, forms) | "sm" 32px (inside cards, toolbars)
 * block: full-width 44px (auth screens)
 * Pass `as={Link}` + `to` (React Router) or `href` to render a link that looks like a button.
 */
const Button = forwardRef(function Button(
  { variant = "secondary", size = "md", icon, iconRight, loading = false, block = false, as, className, children, disabled, type = "button", ...rest },
  ref
) {
  const iconSize = size === "sm" ? 14 : 15;
  const classes = cx(
    "ot-btn",
    `ot-btn--${variant}`,
    `ot-btn--${size}`,
    children == null && "ot-btn--icon-only",
    block && "ot-btn--block",
    className
  );
  const content = (
    <>
      {loading ? <Icon name="loader" size={iconSize} className="ot-spin" /> : icon && <Icon name={icon} size={iconSize} />}
      {children != null && <span>{children}</span>}
      {iconRight && <Icon name={iconRight} size={iconSize + 2} />}
    </>
  );

  const Component = as ?? (rest.href ? "a" : "button");
  if (Component !== "button") {
    return (
      <Component ref={ref} className={classes} aria-disabled={disabled || undefined} {...rest}>
        {content}
      </Component>
    );
  }
  return (
    <button ref={ref} type={type} className={classes} disabled={disabled || loading} aria-busy={loading || undefined} {...rest}>
      {content}
    </button>
  );
});

export default Button;
