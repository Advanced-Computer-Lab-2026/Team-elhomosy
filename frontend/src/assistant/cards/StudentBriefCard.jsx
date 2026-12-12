import { StatusBadge } from '../../components/ui';
import { CardShell, MaybeLink } from './Shell';

/** studentBrief: { student: { name, studentId, major?, semester?, gpa?, status? }, facts: [{ label, value }], to?, highlight? } */
export default function StudentBriefCard({ card }) {
  const s = card.student ?? {};
  return (
    <CardShell title={<MaybeLink to={card.to} highlight={card.highlight}>{s.name}</MaybeLink>} tag={s.status ? <StatusBadge status={s.status} /> : null}>
      <p className="hs-muted">
        {[s.studentId, s.major, s.semester && `semester ${s.semester}`, s.gpa != null && `GPA ${s.gpa}`].filter(Boolean).join(' · ')}
      </p>
      <dl className="hs-facts">
        {(card.facts ?? []).map((f, k) => (
          <div key={k} className="hs-fact">
            <dt>{f.label}</dt>
            <dd>{String(f.value)}</dd>
          </div>
        ))}
      </dl>
    </CardShell>
  );
}
