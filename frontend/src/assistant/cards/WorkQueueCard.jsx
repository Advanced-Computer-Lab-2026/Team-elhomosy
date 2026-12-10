import { Badge } from '../../components/ui';
import { CardShell, MaybeLink, PRIORITY_TONE } from './Shell';

/** workQueue: { role, items: WorkItem[], total } (WorkItem = id, type, title, detail, priority, reason, link, ...). */
export default function WorkQueueCard({ card }) {
  const items = card.items ?? [];
  return (
    <CardShell title={card.title ?? 'To-dos'} tag={card.total > items.length ? <span className="hs-muted">{items.length} of {card.total}</span> : null}>
      <ul className="hs-rows">
        {items.map((i) => (
          <li key={i.id ?? i.title} className="hs-row">
            <div className="hs-row__main">
              <MaybeLink to={i.link?.to} highlight={i.link?.highlight}>
                <span className="hs-row__label">{i.title}</span>
              </MaybeLink>
              {i.detail && <span className="hs-row__detail">{i.detail}</span>}
              {i.reason && <span className="hs-row__detail">{i.reason}</span>}
            </div>
            {i.priority && <Badge tone={PRIORITY_TONE[i.priority] ?? 'neutral'}>{i.priority}</Badge>}
          </li>
        ))}
      </ul>
      {items.length === 0 && <p className="hs-muted">Nothing waiting.</p>}
    </CardShell>
  );
}
