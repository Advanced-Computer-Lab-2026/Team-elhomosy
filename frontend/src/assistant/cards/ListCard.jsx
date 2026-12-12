import { StatusBadge } from '../../components/ui';
import { CardShell, MaybeLink } from './Shell';
import ClampText from './ClampText';

/** list: { title?, items: [{ label, detail?, to?, highlight?, status? }], total? } */
export default function ListCard({ card }) {
  const items = card.items ?? [];
  return (
    <CardShell title={card.title} tag={card.total > items.length ? <span className="hs-muted">{items.length} of {card.total}</span> : null}>
      <ul className="hs-rows">
        {items.map((i, k) => (
          <li key={k} className="hs-row">
            <div className="hs-row__main">
              <MaybeLink to={i.to} highlight={i.highlight}>
                <span className="hs-row__label">{i.label}</span>
              </MaybeLink>
              {i.detail && <ClampText className="hs-row__detail">{i.detail}</ClampText>}
            </div>
            {i.status && <StatusBadge status={String(i.status)} />}
          </li>
        ))}
      </ul>
    </CardShell>
  );
}
