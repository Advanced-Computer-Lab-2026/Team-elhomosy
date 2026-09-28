import { forwardRef } from "react";

/** Native checkbox tinted teal. For settings that apply instantly, use <Switch>. */
const Checkbox = forwardRef(function Checkbox({ label, className, ...inputProps }, ref) {
  return (
    <label className={`ot-check ${className ?? ""}`.trim()}>
      <input ref={ref} type="checkbox" {...inputProps} />
      {label}
    </label>
  );
});

export default Checkbox;
