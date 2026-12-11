import { Icon } from '../../../components/ui';

/**
 * Module 11, a closed meeting's saved note and plan (read only). The rest of the meeting page's parts are in MeetingBrief.jsx.
 * Everything here is for the advisor (and the Coordinator), never the student.
 */

const LOAD_LABEL = { light: 'Light', balanced: 'Balanced', heavy: 'Heavy' };

/** A closed meeting: the advisor's saved note and plan, read only. */
export function SavedMeeting({ meeting }) {
  const plan = meeting.plan;
  const lines = plan
    ? [
        plan.addedToDraft?.length > 0 && ['Added to the draft', plan.addedToDraft.join(', ')],
        plan.agreed?.length > 0 && ['Agreed, not added yet', plan.agreed.join(', ')],
        plan.removalsRequested?.length > 0 && ['Removal requested', plan.removalsRequested.join(', ')],
        plan.hours > 0 && ['Term load', `${plan.hours} h · ${LOAD_LABEL[plan.load] ?? plan.load} (effort ${plan.effort} h)`],
      ].filter(Boolean)
    : [];
  return (
    <section className="mp-saved" aria-labelledby="mp-saved">
      <h2 id="mp-saved" className="mp-label">{meeting.status === 'missed' ? 'Missed meeting' : 'Meeting note and plan'}</h2>
      {meeting.advisorNote ? <p className="mp-saved__note">{meeting.advisorNote}</p> : <p className="mp-muted">No note was written.</p>}
      {lines.length > 0 && (
        <dl className="mp-rows mp-rows--plan">
          {lines.map(([k, v]) => (
            <div key={k} className="mp-row">
              <dt>{k}</dt>
              <dd>{v}</dd>
            </div>
          ))}
        </dl>
      )}
      {meeting.tickedPoints?.length > 0 && (
        <ul className="mp-saved__points">
          {meeting.tickedPoints.map((p) => (
            <li key={p}>
              <Icon name="check" size={13} /> {p}
            </li>
          ))}
        </ul>
      )}
    </section>
  );
}
