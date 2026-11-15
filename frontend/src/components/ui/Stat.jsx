/**
 * One key figure: a small label over a value, with an optional hint. No box and no icon tile: figures sit in a row
 * separated by thin lines (put them in a .dash-stats / .ot-stats row). Only show figures that help the user decide
 * what to do next (see .claude/skills/guc-ui). `icon` is accepted for older callers but not shown.
 */
// eslint-disable-next-line no-unused-vars
export default function Stat({ label, value, icon, hint }) {
  return (
    <div className="ot-stat">
      <div className="ot-stat__top">{label}</div>
      <div className="ot-stat__value">{value}</div>
      {hint && <div className="ot-stat__hint">{hint}</div>}
    </div>
  );
}
