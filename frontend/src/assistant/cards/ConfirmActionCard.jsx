import { Tag } from '../../components/ui';
import { CardShell } from './Shell';

/**
 * confirmAction: { actionId, title, summary, changes: [{ label, before, after }], expiresAt }.
 * A PROPOSAL: nothing has happened. There is NO button: the user answers in the chat ("yes" saves).
 */
export default function ConfirmActionCard({ card }) {
  return (
    <CardShell title={card.title ?? 'Proposed change'} tag={<Tag>Not saved yet</Tag>} className="hs-card--confirm">
      <table className="hs-changes">
        <thead>
          <tr>
            <th scope="col"><span className="hs-sr">What</span></th>
            <th scope="col">Now</th>
            <th scope="col">After</th>
          </tr>
        </thead>
        <tbody>
          {(card.changes ?? []).map((c, k) => (
            <tr key={k}>
              <th scope="row">{c.label}</th>
              <td>{c.before}</td>
              <td>{c.after}</td>
            </tr>
          ))}
        </tbody>
      </table>
      {card.summary && <p className="hs-muted">{card.summary}</p>}
      <p className="hs-hint">Say yes to save it, or tell me what to change.</p>
    </CardShell>
  );
}
