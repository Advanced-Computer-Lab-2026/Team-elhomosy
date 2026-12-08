import { Badge, Tag } from '../../components/ui';
import { CardShell } from './Shell';

/**
 * gpaCalculator: { currentGpa, hours, target?, neededAverage?, outcome?, resultingGpa?, bestGpa?,
 *   courses: [{ code, creditHours, grade?, suggested?, locked? }] }   GUC scale: lower is better.
 */
const OUTCOME = { reachable: ['Reachable', 'success'], already_safe: ['Already safe', 'info'], impossible: ['Not reachable this term', 'danger'] };
const f = (n) => (n == null ? '—' : Number(n).toFixed(2));

export default function GpaCalculatorCard({ card }) {
  const [label, tone] = OUTCOME[card.outcome] ?? [];
  return (
    <CardShell title={card.title ?? 'GPA'} tag={label ? <Badge tone={tone}>{label}</Badge> : null}>
      <div className="hs-stats">
        <div className="hs-stat"><span className="hs-stat__value">{f(card.currentGpa)}</span><span className="hs-stat__label">Current GPA</span></div>
        {card.target != null && <div className="hs-stat"><span className="hs-stat__value">{f(card.target)}</span><span className="hs-stat__label">Target</span></div>}
        {card.neededAverage != null && <div className="hs-stat"><span className="hs-stat__value">{f(card.neededAverage)}</span><span className="hs-stat__label">Needed this term</span></div>}
        {(card.resultingGpa ?? card.bestGpa) != null && (
          <div className="hs-stat"><span className="hs-stat__value">{f(card.resultingGpa ?? card.bestGpa)}</span><span className="hs-stat__label">{card.outcome === 'impossible' ? 'Best possible' : 'Would be'}</span></div>
        )}
      </div>
      <ul className="hs-rows">
        {(card.courses ?? []).map((c) => (
          <li key={c.code} className="hs-row">
            <span className="hs-row__label">{c.code} <span className="hs-muted">{c.creditHours} h</span></span>
            {c.locked ? <Tag>{c.grade} (yours)</Tag> : c.suggested ? <Tag>min. {c.suggested}</Tag> : c.grade ? <Tag>{c.grade}</Tag> : null}
          </li>
        ))}
      </ul>
      <p className="hs-muted">Lower is better on the GUC scale. A calculation, not a promise.</p>
    </CardShell>
  );
}
