import { Fragment } from 'react';
import { Icon } from '../../../components/ui';

/**
 * Step indicator for the reset-password flow, drawn with the shared ot-stepper styles.
 * steps: ['Email', 'Code', 'New password'] · current: index of the active step
 */
export default function Stepper({ steps, current }) {
  return (
    <ol className="ot-stepper" style={{ listStyle: 'none', margin: 0, padding: 0 }} aria-label="Progress">
      {steps.map((label, i) => {
        const done = i < current;
        const state = done ? 'ot-step--done' : i === current ? 'ot-step--current' : '';
        return (
          <Fragment key={label}>
            {i > 0 && <li aria-hidden="true" className={`ot-step__line${i <= current ? ' ot-step__line--done' : ''}`} />}
            <li className={`ot-step ${state}`} aria-current={i === current ? 'step' : undefined}>
              <span className="ot-step__dot">{done ? <Icon name="check" size={14} /> : i + 1}</span>
              {label}
            </li>
          </Fragment>
        );
      })}
    </ol>
  );
}
