import { useState } from 'react';
import { Link } from 'react-router-dom';
import { Badge, Icon } from '../../../components/ui';

const TREND = { better: { label: 'Improving', tone: 'success' }, worse: { label: 'Slipping', tone: 'warning' }, steady: { label: 'Steady', tone: 'neutral' } };
const gpaText = (v) => (v == null ? '—' : v.toFixed(2));

/** One compact strip: the current GPA and how far the degree is. GUC's scale is reversed: lower is better. */
export function AcademicPicture({ academic }) {
  const trend = TREND[academic.trend];
  const hours = [`${academic.completedHours} h done`, academic.inProgressHours > 0 && `${academic.inProgressHours} h in progress`, academic.remainingHours != null && `${academic.remainingHours} h left`]
    .filter(Boolean)
    .join(' · ');
  return (
    <section className="ap-ac" aria-label="Academic picture">
      <div className="ap-ac__gpa">
        <span className="ap-ac__key">GPA</span>
        <span className="ap-ac__big">{gpaText(academic.gpa)}</span>
        {trend && <Badge tone={trend.tone}>{trend.label}</Badge>}
      </div>
      <div className="ap-ac__degree">
        <div className="ap-ac__line">
          <span className="ap-ac__key">Degree{academic.percent != null && ` · ${academic.percent}%`}</span>
          <span className="ap-ac__sub">{hours}</span>
        </div>
        {academic.percent != null && (
          <span className="ap-ac__bar" role="img" aria-label={`${academic.percent}% of the degree hours completed`}>
            <i style={{ width: `${academic.percent}%` }} />
          </span>
        )}
      </div>
    </section>
  );
}

/** The brief's lines. Each one opens to show the records behind it, with links to the pages that hold them. */
export function BriefRows({ rows }) {
  const [open, setOpen] = useState(null);
  return (
    <div className="ap-md__rows">
      {rows.map((r) => {
        const expanded = open === r.key;
        return (
          <div key={r.key} className="ap-why">
            <button type="button" className="ap-md__row" aria-expanded={expanded} aria-controls={`ap-why-${r.key}`} onClick={() => setOpen(expanded ? null : r.key)}>
              <span className="ap-md__rowlabel">
                <Icon name={expanded ? 'chevDown' : 'chevRight'} size={13} />
                {r.label}
              </span>
              <span className="ap-md__rowdetail">{r.detail}</span>
              <Badge tone={r.tone}>{r.tag}</Badge>
            </button>
            {expanded && (
              <ul id={`ap-why-${r.key}`} className="ap-why__list">
                {r.why.map((w, i) => (
                  <li key={i}>
                    <span>{w.text}</span>
                    {w.to && <Link to={w.to}>{w.linkLabel}</Link>}
                  </li>
                ))}
              </ul>
            )}
          </div>
        );
      })}
    </div>
  );
}
