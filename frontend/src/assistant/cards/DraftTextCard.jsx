import { Button, Tag, useToast } from '../../components/ui';
import { CardShell } from './Shell';

/** draftText: { title?, text, field?, to? }. Always a DRAFT the user edits and submits on the page. */
export default function DraftTextCard({ card }) {
  const toast = useToast();
  const copy = async () => {
    try {
      await navigator.clipboard.writeText(card.text ?? '');
      toast('Draft copied');
    } catch {
      toast('Could not copy: select the text and copy it', { tone: 'danger' });
    }
  };
  return (
    <CardShell title={card.title ?? 'Draft'} tag={<Tag>Draft</Tag>} className="hs-card--draft">
      <p className="hs-draft">{card.text}</p>
      <div className="hs-card__foot">
        <span className="hs-muted">Edit it and submit it yourself on the page.</span>
        <Button size="sm" icon="file" onClick={copy}>
          Copy
        </Button>
      </div>
    </CardShell>
  );
}
