import WorkQueueCard from './WorkQueueCard';
import ListCard from './ListCard';
import StudentBriefCard from './StudentBriefCard';
import DraftTextCard from './DraftTextCard';
import ChecklistCard from './ChecklistCard';
import StatCard from './StatCard';
import GpaCalculatorCard from './GpaCalculatorCard';
import CoursePlanCard from './CoursePlanCard';
import ConfirmActionCard from './ConfirmActionCard';
import FallbackCard from './FallbackCard';

/** One renderer per card type of backend/src/assistant/contracts.js (CARD_TYPES); unknown types get the fallback. */
export const CARD_RENDERERS = Object.freeze({
  workQueue: WorkQueueCard,
  list: ListCard,
  studentBrief: StudentBriefCard,
  draftText: DraftTextCard,
  checklist: ChecklistCard,
  stat: StatCard,
  gpaCalculator: GpaCalculatorCard,
  coursePlan: CoursePlanCard,
  confirmAction: ConfirmActionCard,
});

export default function Cards({ cards }) {
  return (
    <div className="hs-cards">
      {cards.map((card, k) => {
        const Renderer = CARD_RENDERERS[card?.type] ?? FallbackCard;
        return <Renderer key={k} card={card ?? {}} />;
      })}
    </div>
  );
}
