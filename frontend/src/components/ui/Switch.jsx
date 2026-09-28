import useControllable from "../../hooks/useControllable";

/**
 * On/off toggle that takes effect immediately (Account active, Published).
 * If the form has a Save button, use <Checkbox> instead.
 */
export default function Switch({ label, checked, defaultChecked = false, onChange, disabled }) {
  const [on, setOn] = useControllable(checked, defaultChecked, onChange);
  return (
    <button type="button" role="switch" aria-checked={on} className="ot-switch" disabled={disabled} onClick={() => setOn(!on)}>
      <span className="ot-switch__track">
        <span className="ot-switch__thumb" />
      </span>
      {label}
    </button>
  );
}
