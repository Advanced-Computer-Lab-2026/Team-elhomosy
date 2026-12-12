import { CardShell } from './Shell';

/** stat: { title?, items: [{ label, value, hint?, tone? }] } */
export default function StatCard({ card }) {
  return (
    <CardShell title={card.title}>
      <div className="hs-stats">
        {(card.items ?? []).map((s, k) => (
          <div key={k} className={`hs-stat${s.tone ? ` hs-stat--${s.tone}` : ''}`}>
            <span className="hs-stat__value">{String(s.value)}</span>
            <span className="hs-stat__label">{s.label}</span>
            {s.hint && <span className="hs-stat__hint">{s.hint}</span>}
          </div>
        ))}
      </div>
    </CardShell>
  );
}
