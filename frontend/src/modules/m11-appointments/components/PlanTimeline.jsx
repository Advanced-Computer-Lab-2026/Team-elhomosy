/**
 * Module 11, "meeting started": the term as one bar of course blocks on a 0 to maxWithExtra hours scale.
 * Each block's width is its credit hours (positioned in % so the 30 h line sits exactly at 30 h).
 *   draft courses: dark teal · a course on a weak base: 5px yellow bottom line · a pending removal: striped
 *   added in this meeting: light teal, a button that takes it back out · then "free" up to the allowance · then "extra"
 * courses: [{ code, hours, kind: 'draft' | 'added', weakBase, removalPending }]
 */
export default function PlanTimeline({ courses, allowance, maxWithExtra, onTakeOut }) {
  const total = courses.reduce((n, c) => n + c.hours, 0);
  const scale = Math.max(maxWithExtra, allowance, total) || 1;
  const pct = (h) => (h / scale) * 100;
  let at = 0;
  const blocks = courses.map((c) => {
    const b = { ...c, left: pct(at), width: pct(c.hours) };
    at += c.hours;
    return b;
  });
  const free = Math.max(0, allowance - total);
  const extraFrom = Math.max(total, allowance);
  const extra = Math.max(0, scale - extraFrom);

  return (
    <div className="pl-tl">
      <div className="pl-tl__bar" role="list" aria-label={`${total} of ${allowance} credit hours planned`}>
        {blocks.map((b) => {
          const classes = ['pl-block', b.kind === 'added' ? 'is-added' : 'is-draft', b.weakBase && 'is-weak', b.removalPending && 'is-removal'].filter(Boolean).join(' ');
          const style = { left: `${b.left}%`, width: `calc(${b.width}% - 3px)` };
          const label = `${b.code}, ${b.hours} h${b.weakBase ? ', weak base' : ''}${b.removalPending ? ', removal pending' : ''}`;
          return b.kind === 'added' ? (
            <button key={b.code} type="button" role="listitem" className={classes} style={style} aria-label={`${label}, added now: take it out`} onClick={() => onTakeOut(b.code)}>
              <span className="pl-block__code">{b.code}</span>
              <span className="pl-block__h">{b.hours} h · ✕</span>
            </button>
          ) : (
            <div key={b.code} role="listitem" className={classes} style={style} aria-label={label}>
              <span className="pl-block__code">{b.code}</span>
              <span className="pl-block__h">{b.hours} h</span>
            </div>
          );
        })}
        {free > 0 && (
          <div className="pl-block is-free" style={{ left: `${pct(total)}%`, width: `calc(${pct(free)}% - 3px)` }} aria-label={`${free} hours free`}>
            <span className="pl-block__h">{free} h free</span>
          </div>
        )}
        {extra > 0 && (
          <div className="pl-block is-extra" style={{ left: `${pct(extraFrom)}%`, width: `${pct(extra)}%` }} aria-label={`${extra} extra hours possible`}>
            <span className="pl-block__h">extra</span>
          </div>
        )}
        <span className="pl-tl__line" style={{ left: `${pct(allowance)}%` }} aria-hidden="true" />
      </div>
      <div className="pl-tl__scale" aria-hidden="true">
        <span>0 h</span>
        <span className="pl-tl__allow" style={{ right: `${100 - pct(allowance)}%` }}>
          {allowance} h allowance
        </span>
        <span>{scale} h</span>
      </div>
      <div className="pl-legend" aria-label="Legend">
        <span><i className="pl-sw pl-sw--draft" />In the draft</span>
        <span><i className="pl-sw pl-sw--added" />Added now (tap to take out)</span>
        <span><i className="pl-sw pl-sw--weak" />Weak base, counts heavier</span>
        <span><i className="pl-sw pl-sw--removal" />Removal pending</span>
        <span><i className="pl-sw pl-sw--extra" />Extra hours</span>
      </div>
    </div>
  );
}
