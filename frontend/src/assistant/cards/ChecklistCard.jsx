import { Icon } from '../../components/ui';
import { CardShell } from './Shell';
import ClampText from './ClampText';

/** checklist: { title?, items: [{ label, done, detail? }] } */
export default function ChecklistCard({ card }) {
  return (
    <CardShell title={card.title}>
      <ul className="hs-checks">
        {(card.items ?? []).map((i, k) => (
          <li key={k} className={`hs-check${i.done ? ' is-done' : ''}`}>
            <Icon name={i.done ? 'checkCircle' : 'alert'} size={14} />
            <div>
              <span className="hs-row__label">{i.label}</span>
              {i.detail && <ClampText className="hs-row__detail">{i.detail}</ClampText>}
            </div>
          </li>
        ))}
      </ul>
    </CardShell>
  );
}
