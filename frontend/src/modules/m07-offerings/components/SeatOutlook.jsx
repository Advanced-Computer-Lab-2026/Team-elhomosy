import { useState } from 'react';
import { Badge, Button, Icon } from '../../../components/ui';
import M7Modal from './M7Modal';
import SeatGauge from './SeatGauge';
import { CONFIDENCE_TEXT, STATUS_LABEL, STATUS_TONE, TYPE_LABEL, plural, summaryText } from '../seatOutlook';
import './seat-outlook.css';

/**
 * MODULE 7, Demand Forecast: the SEAT OUTLOOK on the right side of Course Offerings (above the groups).
 *   <SeatOutlook outlook={offering.outlook} onAdd={(suggestion) => openAddGroups(suggestion)} />
 * Only speaks up when there is something to act on:
 *   Short or Tight  a card: one sentence, a Seat Gauge per group type, and one button ("Add 1 tutorial group")
 *   Enough          one quiet line
 *   no outlook      nothing (the forecast could not be worked out, the page works as before)
 * "Why this number?" opens the explanation: who is counted, how sure each part is, and the assumptions.
 * It is an ESTIMATE and says so: the numbers always carry their range.
 */

function WhyModal({ outlook, onClose }) {
  const t = outlook.types?.[outlook.binding];
  return (
    <M7Modal open onClose={onClose} width={640} title="Why this number?" description="An estimate worked out from the students' records and the course rules." footer={<Button onClick={onClose}>Close</Button>}>
      <div className="m07-why">
        <p className="m07-why__sentence">{summaryText(outlook)}</p>

        <dl className="m07-why__nums">
          <div className="m07-why__num">
            <dt>Certain</dt>
            <dd>{outlook.low}</dd>
          </div>
          <div className="m07-why__num">
            <dt>Expected</dt>
            <dd>{outlook.expected}</dd>
          </div>
          <div className="m07-why__num">
            <dt>At most</dt>
            <dd>{outlook.high}</dd>
          </div>
        </dl>
        <p className="m07-why__note">
          {CONFIDENCE_TEXT[outlook.confidence] ?? CONFIDENCE_TEXT.none}.
          {outlook.lastYear ? ` Last time this season (${outlook.lastYear.termName}): ${outlook.lastYear.used} of ${outlook.lastYear.seats} seats were used.` : ''}
          {outlook.live ? ' This term has already started: students already in the groups are counted as they are.' : ''}
          {t ? ` Compared with the ${TYPE_LABEL[outlook.binding].toLowerCase()} seats, the tightest part of the course.` : ''}
        </p>

        <div>
          <h4 className="m07-why__h">Who is counted</h4>
          {outlook.breakdown?.length ? (
            <ul className="m07-why__list">
              {outlook.breakdown.map((row) => (
                <li key={`${row.kind}-${row.label}`}>
                  <span>
                    {row.label}
                    <span className="m07-why__sub">{` · ${plural(row.students, 'student')}`}</span>
                  </span>
                  <span className="m07-why__count">{Number.isInteger(row.expected) ? row.expected : row.expected.toFixed(1)}</span>
                </li>
              ))}
            </ul>
          ) : (
            <p className="m07-why__note">Nobody is expected to need this course yet.</p>
          )}
        </div>

        <div>
          <h4 className="m07-why__h">How it is worked out</h4>
          <ul className="m07-why__assume">
            <li>Students who failed the course, are registered, or have it in a submitted or accepted graduation plan are counted in full.</li>
            <li>Normal students count when their major and next semester match the course: their schedule is fixed.</li>
            <li>Advising students count at 90%, because their Advisor chooses the courses.</li>
            <li>A prerequisite still in progress counts by that course's past pass rate.</li>
            <li>Electives count 35% of the eligible students, because students choose.</li>
          </ul>
        </div>
      </div>
    </M7Modal>
  );
}

export default function SeatOutlook({ outlook, onAdd }) {
  const [why, setWhy] = useState(false);
  // nothing to say when nobody is expected: no "0 students" line
  if (!outlook || ((outlook.status === 'enough' || outlook.status === 'nogroups') && outlook.expected < 1)) return null;

  if (outlook.status === 'nogroups') {
    return (
      <div className="m07-outlook m07-outlook--slim">
        <Icon name="users" size={15} />
        <span className="m07-outlook__text">{`About ${plural(outlook.expected, 'student')} will need this course. It has no groups yet.`}</span>
        {outlook.expected > 0 && (
          <Button size="sm" variant="ghost" onClick={() => setWhy(true)}>
            Why this number?
          </Button>
        )}
        {why && <WhyModal outlook={outlook} onClose={() => setWhy(false)} />}
      </div>
    );
  }

  if (outlook.status === 'enough') {
    return (
      <div className="m07-outlook m07-outlook--slim">
        <Icon name="checkCircle" size={15} />
        <span className="m07-outlook__text">{summaryText(outlook)}</span>
        {outlook.expected > 0 && (
          <Button size="sm" variant="ghost" onClick={() => setWhy(true)}>
            Why this number?
          </Button>
        )}
        {why && <WhyModal outlook={outlook} onClose={() => setWhy(false)} />}
      </div>
    );
  }

  const s = outlook.suggestion;
  const types = Object.entries(outlook.types).sort(([a], [b]) => (a === outlook.binding ? -1 : b === outlook.binding ? 1 : 0));
  return (
    <section className={`m07-outlook is-${outlook.status}`} aria-label="Seat outlook">
      <div className="m07-outlook__head">
        <h3 className="m07-outlook__title">{outlook.live ? 'Seats this term' : 'Seat outlook'}</h3>
        <span className="m07-outlook__live">{outlook.live ? 'students already in the groups count' : 'an estimate'}</span>
        <Badge tone={STATUS_TONE[outlook.status]}>{STATUS_LABEL[outlook.status]}</Badge>
      </div>
      <p className="m07-outlook__sentence">{summaryText(outlook)}</p>
      <div className="m07-outlook__rows">
        {types.map(([type, t]) => (
          <div key={type} className="m07-outlook__row">
            <span className="m07-outlook__type">{TYPE_LABEL[type]}</span>
            <SeatGauge
              seats={t.seats}
              taken={t.taken}
              expected={t.expected ?? outlook.expected}
              low={Math.min(outlook.low, t.expected ?? outlook.expected)}
              high={t.high ?? outlook.high}
              status={t.status}
              label={TYPE_LABEL[type]}
              compact={type !== outlook.binding}
            />
          </div>
        ))}
      </div>
      <div className="m07-outlook__foot">
        <span className="m07-outlook__notes">
          {!outlook.live && <span>{CONFIDENCE_TEXT[outlook.confidence]}</span>}
          {!outlook.live && outlook.lastYear && <span>{`Last ${outlook.lastYear.termName.split(' ')[0]}: ${outlook.lastYear.used} of ${outlook.lastYear.seats} seats used`}</span>}
        </span>
        <Button size="sm" variant="ghost" onClick={() => setWhy(true)}>
          Why this number?
        </Button>
        {s && onAdd && (
          <Button size="sm" variant="primary" icon="plus" onClick={() => onAdd(s)}>
            {`Add ${s.groups} ${TYPE_LABEL[s.type].toLowerCase()} group${s.groups === 1 ? '' : 's'}`}
          </Button>
        )}
      </div>
      {why && <WhyModal outlook={outlook} onClose={() => setWhy(false)} />}
    </section>
  );
}
