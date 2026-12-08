import { CardShell } from './Shell';

/** A card type this panel does not know yet: its title only, never raw data. */
export default function FallbackCard({ card }) {
  return (
    <CardShell title={card?.title ?? 'More details'}>
      <p className="hs-muted">This information can't be shown here yet.</p>
    </CardShell>
  );
}
