import { Link } from 'react-router-dom';
import { Card, Button, Icon, StatusBadge } from '../../../components/ui';
import { formatDateTime } from '../../m05-advisors/utils';

/**
 * What the person viewing must do next for this student, read ONLY from the stored workflow's blocking step
 * (see workflow.js for the wording every module writes). Returns null when nothing is waiting on them.
 *   coordinator          "Coordinator must assign a schedule group" / "Coordinator must assign an advisor"
 *   the student's advisor "Advisor must review the slot-change request" / any other "Advisor must …" (the draft)
 * Administrators only read, and an advisor who isn't this student's advisor has nothing to do here.
 */
export function nextStepFor({ student, role, userId, draftLink, onAssignAdvisor }) {
  const step = student.workflow?.blockingStep ?? '';
  if (role === 'coordinator') {
    if (/^coordinator must assign a schedule group/i.test(step)) {
      return {
        icon: 'layers',
        title: 'Assign a schedule group',
        text: "This student has no weekly schedule until they're placed in a study group.",
        action: { label: 'Assign group', to: `/student-groups?search=${encodeURIComponent(student.studentId)}` },
      };
    }
    if (/^coordinator must assign an advisor/i.test(step) && onAssignAdvisor) {
      return {
        icon: 'userPlus',
        title: 'Assign an advisor',
        text: "No one can build this student's draft schedule until an advisor is assigned.",
        action: { label: 'Assign advisor', onClick: onAssignAdvisor },
      };
    }
    return null;
  }
  if (role === 'advisor' && student.advisor?._id && student.advisor._id === userId && /^advisor must/i.test(step)) {
    if (/slot-change request/i.test(step)) {
      return {
        icon: 'swap',
        title: 'Review the slot-change request',
        text: 'The student asked to change a slot. Their schedule stays on hold until you accept or reject it.',
        action: { label: 'Review requests', to: `/slot-change-requests?search=${encodeURIComponent(student.studentId)}` },
      };
    }
    if (draftLink) {
      const what = step.replace(/^advisor must\s*/i, '');
      return {
        icon: 'calendar',
        title: what.charAt(0).toUpperCase() + what.slice(1),
        text: "The student can't review their schedule until the draft is marked ready.",
        action: { label: 'Open draft', to: draftLink },
      };
    }
  }
  return null;
}

/** The next-step card: icon, bold title + status badge, one sentence, "Updated …", the primary action on the right. */
export default function StudentNextStep({ next, workflow }) {
  if (!next) return null;
  const { action } = next;
  return (
    <Card className="m04-next">
      <span className="m04-next__icon" aria-hidden="true">
        <Icon name={next.icon} size={18} />
      </span>
      <div className="m04-next__body">
        <div className="m04-next__titlerow">
          <h2 className="m04-next__title">{next.title}</h2>
          {workflow?.status && <StatusBadge status={workflow.status} />}
        </div>
        <p className="m04-next__text">{next.text}</p>
        {workflow?.updatedAt && <span className="m04-next__time">Updated {formatDateTime(workflow.updatedAt)}</span>}
      </div>
      <div className="m04-next__action">
        {action.to ? (
          <Button variant="primary" as={Link} to={action.to}>
            {action.label}
          </Button>
        ) : (
          <Button variant="primary" onClick={action.onClick}>
            {action.label}
          </Button>
        )}
      </div>
    </Card>
  );
}
