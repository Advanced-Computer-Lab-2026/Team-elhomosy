import { Note, Stat } from '../../../components/ui';

/**
 * MODULE 6, req 73: selected, allowed, extra and remaining credit hours of the draft.
 *   credit  from GET draft-schedule: { allowance, extra, awaitingExtra, limit, usedHours, remaining }
 */
export default function CreditHoursSummary({ credit }) {
  const over = credit.remaining < 0;
  return (
    <div className="ot-col">
      <div className="ot-grid ot-grid--4">
        <Stat label="Selected" value={credit.usedHours} icon="book" hint="Courses in this draft" />
        <Stat label="Allowed" value={credit.allowance} icon="sliders" hint="Semester and standing (req 59)" />
        <Stat
          label="Extra"
          value={credit.extra}
          icon="plus"
          hint={credit.awaitingExtra ? `${credit.awaitingExtra} more approved, awaiting payment` : 'Approved and settled'}
        />
        <Stat
          label="Remaining"
          value={over ? `${-credit.remaining} over` : credit.remaining}
          icon={over ? 'alert' : 'checkCircle'}
          hint={`Allowed + extra − selected = ${credit.limit} − ${credit.usedHours}`}
        />
      </div>
      {over && <Note>This draft is over its credit-hour limit: remove a non-mandatory course before adding anything else.</Note>}
    </div>
  );
}
