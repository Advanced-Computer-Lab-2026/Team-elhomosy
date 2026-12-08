import { Tag } from '../../components/ui';
import { CardShell } from './Shell';

/**
 * coursePlan: { title?, target?, estimated?, allowance?, semester?, estimateLabel?, notes?, leftOut?,
 *   terms: [{ label, hours, allowance?, courses: [{ code, name?, creditHours, kind?, why?, warnings?, estimate? }],
 *             warnings?, info?, bachelorHumanities?, leftOut? }] }
 * Every bundle is a SUGGESTION; difficulty and workload are student estimates; warnings read "Be careful".
 */
const name = (c) => (c.code === 'BACHELOR-PROJECT' ? 'Bachelor project' : c.code?.startsWith('ELECTIVE') ? 'Elective' : c.code);

export default function CoursePlanCard({ card }) {
  return (
    <CardShell title={card.title ?? 'Suggestion'} tag={<Tag>Suggestion</Tag>}>
      {card.estimated && <p className="hs-muted">Offerings are estimated (not published yet): clashes are not checked.</p>}
      {(card.terms ?? []).map((t, k) => (
        <div key={k} className="hs-bundle">
          <div className="hs-bundle__head">
            <span className="hs-row__label">{t.label}</span>
            <span className="hs-muted">{t.hours}{t.allowance ? ` / ${t.allowance}` : ''} h</span>
          </div>
          <ul className="hs-rows">
            {(t.courses ?? []).map((c) => (
              <li key={c.code} className="hs-row hs-row--stack">
                <span className="hs-row__label">
                  {name(c)} {c.name && c.name !== name(c) && <span className="hs-muted">{c.name}</span>} <span className="hs-muted">· {c.creditHours} h</span>
                </span>
                {c.estimate && (
                  <span className="hs-row__detail">
                    {c.estimate.difficulty}
                    {c.estimate.project ? ` · ${c.estimate.project} project` : ''} ({card.estimateLabel ?? 'student estimates'})
                  </span>
                )}
                {(c.warnings ?? []).map((w, j) => <span key={j} className="hs-row__detail hs-warn">{w}</span>)}
              </li>
            ))}
          </ul>
          {(t.warnings ?? []).map((w, j) => (
            <p key={`w${j}`} className="hs-warn">{w.startsWith('Be careful') ? w : `Be careful: ${w}`}</p>
          ))}
          {(t.bachelorHumanities ?? []).length > 0 && (
            <p className="hs-muted">Extra hours with the bachelor project: {t.bachelorHumanities.map((h) => `${h.code} (EGP ${Number(h.estimatedCost).toLocaleString('en-US')})`).join(', ')}</p>
          )}
        </div>
      ))}
      {(card.leftOut ?? []).length > 0 && (
        <details className="hs-details">
          <summary>Not possible ({card.leftOut.length})</summary>
          <ul className="hs-rows">
            {card.leftOut.map((l, k) => (
              <li key={k} className="hs-row hs-row--stack">
                <span className="hs-row__label">{l.code}</span>
                <span className="hs-row__detail">{l.reason}</span>
              </li>
            ))}
          </ul>
        </details>
      )}
      {(card.notes ?? []).map((n, k) => <p key={`n${k}`} className="hs-muted">{n}</p>)}
    </CardShell>
  );
}
