import { forwardRef, useId, useState } from "react";
import Icon from "./Icon";
import cx from "./cx";

/**
 * 40px labelled input. Label always above the field (never use the placeholder as the label).
 * icon: mail (emails) · lock (passwords) · calendar (dates) · clock (deadlines) · search (lookups)
 * error: shows red border + message under the field.
 */
const TextField = forwardRef(function TextField(
  { label, icon, hint, error, trailing, width, className, id, type = "text", ...inputProps },
  ref
) {
  const autoId = useId();
  const inputId = id ?? autoId;
  const messageId = `${inputId}-msg`;
  const message = error || hint;

  return (
    <div className={cx("ot-field", error && "ot-field--error", className)} style={width ? { width, flex: "none" } : undefined}>
      {label && <label htmlFor={inputId}>{label}</label>}
      <span className="ot-field__box">
        {icon && <Icon name={icon} />}
        <input
          ref={ref}
          id={inputId}
          type={type}
          className="ot-field__input"
          aria-invalid={error ? true : undefined}
          aria-describedby={message ? messageId : undefined}
          {...inputProps}
        />
        {trailing}
      </span>
      {message && (
        <span id={messageId} className="ot-field__hint" role={error ? "alert" : undefined}>
          {message}
        </span>
      )}
    </div>
  );
});

/** TextField with a lock icon and a show/hide toggle. Use for every password input. */
export const PasswordField = forwardRef(function PasswordField(props, ref) {
  const [visible, setVisible] = useState(false);
  return (
    <TextField
      ref={ref}
      icon="lock"
      autoComplete="current-password"
      {...props}
      type={visible ? "text" : "password"}
      trailing={
        <button
          type="button"
          className="ot-iconbtn"
          style={{ width: 24, height: 24 }}
          aria-label={visible ? "Hide password" : "Show password"}
          onClick={() => setVisible((v) => !v)}
        >
          <Icon name={visible ? "eyeOff" : "eye"} />
        </button>
      }
    />
  );
});

export default TextField;
