import { stageOf } from '../workflow';

/**
 * MODULE 4: a student's workflow as a row of dots (3 for normal students, 4 for advising students). Each dot has its
 * stage name as a tooltip / aria-label. tone: 'you' (teal: waiting on the coordinator), 'others' (grey) or 'done'
 * (every dot light grey and filled).
 */
export default function WorkflowStepper({ student, tone }) {
  const { stages, current, done } = stageOf(student);
  return (
    <ol className={`m04-stepper is-${done ? 'done' : tone}`} aria-label={done ? 'Workflow complete' : `Workflow stage ${current} of ${stages.length}`}>
      {stages.map((name, i) => {
        const n = i + 1;
        const state = done || n < current ? 'complete' : n === current ? 'current' : 'todo';
        const label = `${name}: ${state === 'complete' ? 'done' : state === 'current' ? 'now' : 'not yet'}`;
        return (
          <li key={name} className={`m04-stepper__step is-${state}`} title={label} aria-label={label}>
            <span className="m04-stepper__dot" />
          </li>
        );
      })}
    </ol>
  );
}
