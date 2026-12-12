import { useState } from 'react';
import { Badge, Button, Icon } from '../../../components/ui';
import M7Modal from './M7Modal';
import SeatGauge from './SeatGauge';
import { CONFIDENCE_TEXT, KIND_INFO, STATUS_LABEL, STATUS_TONE, TYPE_LABEL, groupOf, plural, shareText, summaryText } from '../seatOutlook';
import './seat-outlook.css';

/** Rounds the values to whole students so that they add up to `total` (largest remainders get the extra ones). */
function wholeNumbers(values, total) {
  const floors = values.map((v) => Math.floor(v));
  let left = Math.max(0, Math.round(total) - floors.reduce((a, b) => a + b, 0));
  const order = values.map((v, i) => [v - Math.floor(v), i]).sort((a, b) => b[0] - a[0]);
  for (const [, i] of order) {
    if (left <= 0) break;
    floors[i] += 1;
    left -= 1;
  }
  return floors;
}

/**
 * MODULE 7, Demand Forecast: the SEAT OUTLOOK on the right side of Course Offerings (above the groups).
 *   <SeatOutlook outlook={offering.outlook} onAdd={(suggestion) => openAddGroups(suggestion)} />
 * Only speaks up when there is something to act on:
 *   Short or Tight  a card: one sentence, a Seat Gauge per group type, and one button ("Add 1 tutorial group")
 *   Enough          one quiet line
 *   no outlook      nothing (the forecast could not be worked out, the page works as before)
 * "Why this number?" opens the explanation: the number with its range, then who is counted and how much each group counts.
 * It is an ESTIMATE and says so: the numbers always carry their range.
 */

export function WhyModal({ outlook, onClose }) {
  const t = outlook.types?.[outlook.binding];
  const rows = outlook.breakdown ?? [];
  const whole = wholeNumbers(rows.map((r) => r.expected), outlook.expected); // 5 + 1.8 + 0.9 shows as 5 + 2 + 1, adding up to the 8 on top
  const top = Math.max(...whole, 1);
  const span = Math.max(outlook.high, outlook.expected, 1);
  const part = (n) => `${(Math.max(0, n) / span) * 100}%`;
  const note = [
    outlook.lastYear && `Last ${outlook.lastYear.termName.split(' ')[0]}: ${outlook.lastYear.used} of ${outlook.lastYear.seats} seats were used.`,
    outlook.live && 'This term has started, so students already in the groups count as they are.',
  ].filter(Boolean);
  return (
    <M7Modal open onClose={onClose} width={560} title="Why this number?" description="A guess from the students' records, not a promise." footer={<Button onClick={onClose}>Close</Button>}>
      <div className="m07-why">
        <section className={`m07-why__hero is-${outlook.status}`}>
          <div className="m07-why__top">
            <span className="m07-why__big">{outlook.expected}</span>
            <span className="m07-why__bigtext">{outlook.live ? 'students in the course' : 'students expected'}</span>
            <span className="m07-why__sure">{CONFIDENCE_TEXT[outlook.confidence] ?? CONFIDENCE_TEXT.none}</span>
          </div>
          {!outlook.live && outlook.high > outlook.low && (
            <div className="m07-why__range" role="img" aria-label={`${outlook.low} sure, ${outlook.expected} expected, up to ${outlook.high}`}>
              <div className="m07-why__track">
                <i className="is-sure" style={{ width: part(outlook.low) }} />
                <i className="is-maybe" style={{ width: part(outlook.expected - outlook.low) }} />
                <i className="is-up" style={{ width: part(outlook.high - outlook.expected) }} />
              </div>
              <div className="m07-why__ends">
                <span>{`${outlook.low} sure`}</span>
                <span>{`up to ${outlook.high}`}</span>
              </div>
            </div>
          )}
          {t && (
            <div className="m07-why__seats">
              <span>{`${TYPE_LABEL[outlook.binding]} seats: ${t.seats}`}</span>
              <Badge tone={STATUS_TONE[outlook.status]}>{STATUS_LABEL[outlook.status]}</Badge>
            </div>
          )}
        </section>

        <div>
          <h4 className="m07-why__h">Who is counted</h4>
          {rows.length ? (
            <ul className="m07-why__list">
              {rows.map((row, i) => {
                const info = KIND_INFO[row.kind] ?? { title: row.label, tone: 'maybe', how: () => '' };
                const each = shareText(row.expected / Math.max(row.students, 1));
                const group = groupOf(row);
                return (
                  <li key={`${row.kind}-${row.label}`} className={`m07-why__row is-${info.tone}`}>
                    <div className="m07-why__rowhead">
                      <b>{info.title}</b>
                      {group && <span className="m07-why__group">{group}</span>}
                      <span className="m07-why__val">{whole[i]}</span>
                    </div>
                    <div className="m07-why__bar">
                      <i style={{ width: `${(whole[i] / top) * 100}%` }} />
                    </div>
                    <p className="m07-why__how">{`${plural(row.students, 'student')}. ${info.how(each, row)}`}</p>
                  </li>
                );
              })}
            </ul>
          ) : (
            <p className="m07-why__quiet">Nobody is expected to need this course yet.</p>
          )}
        </div>

        {note.length > 0 && <p className="m07-why__quiet">{note.join(' ')}</p>}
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
        <span className="m07-outlook__live">{outlook.live ? 'students already in the groups count' : 'a guess from student records'}</span>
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
