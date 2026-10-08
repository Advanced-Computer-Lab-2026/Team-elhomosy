import { Badge, Icon } from '../../../components/ui';
import { formatDay, formatFull, isDeadlinePassed, termStatus } from '../termUtils.js'

/** One selectable card in the "All terms" row. */
export default function TermCard({ term, selected, onSelect }) {
  const status = termStatus(term);

  return (
    <button
      type="button"
      onClick={onSelect}
      aria-pressed={selected}
      style={{
        display: 'flex',
        alignItems: 'center',
        gap: 'var(--space-3)',
        width: '100%',
        padding: 'var(--space-4)',
        textAlign: 'left',
        font: 'inherit',
        color: 'inherit',
        cursor: 'pointer',
        borderRadius: 'var(--radius-lg, 12px)',
        background: 'var(--surface, white)',
        border: selected ? '2px solid var(--primary)' : '1px solid color-mix(in srgb, var(--primary) 20%, transparent)',
      }}
    >
      <span
        style={{
          display: 'grid',
          placeItems: 'center',
          width: 40,
          height: 40,
          flex: 'none',
          borderRadius: 'var(--radius-md, 8px)',
          background: 'color-mix(in srgb, var(--primary) 12%, transparent)',
          color: 'var(--primary)',
        }}
      >
        <Icon name="calendar" size={20} />
      </span>

      <span style={{ flex: 1, minWidth: 0 }}>
        <span style={{ display: 'block', fontWeight: 600 }}>{term.name}</span>
        <span style={{ display: 'block', fontSize: 13, opacity: 0.75 }}>
          {formatFull(term.termStart)} – {formatFull(term.termEnd)}
        </span>
           <span style={{ display: 'block', fontSize: 13, opacity: 0.75 }}>
     Advising {isDeadlinePassed(term.advisingDeadline) ? 'closed' : 'closes'} {formatDay(term.advisingDeadline)}
     {' · '}
     Swap {isDeadlinePassed(term.swapDeadline) ? 'closed' : 'closes'} {formatDay(term.swapDeadline)}
   </span>
      </span>

      <Badge tone={status.tone} dot>
        {status.label}
      </Badge>
    </button>
  );
}
