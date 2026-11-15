import { Icon } from '../../../components/ui';
import { sessionRows } from '../groupText';

/**
 * MODULE 7: "Tue & Wed   Slot 3 · 11:45–13:15   H1" (with calendar, clock and pin icons) for a group's sessions (one row per different time/room).
 *   <GroupWhen sessions={group.sessions} />
 */
export default function GroupWhen({ sessions }) {
  return (
    <span className="ot-col ot-gap-1">
      {sessionRows(sessions).map((r, i) => (
        <span key={i} className="ot-row ot-gap-4 ot-muted">
          <span className="ot-row ot-gap-1">
            <Icon name="calendar" size={15} />
            {r.days}
          </span>
          <span className="ot-row ot-gap-1">
            <Icon name="clock" size={15} />
            <span>
              {r.slot && <strong className="ot-text ot-semibold">{`Slot ${r.slot}`}</strong>}
              {r.slot ? ` · ${r.time}` : r.time}
            </span>
          </span>
          <span className="ot-row ot-gap-1">
            <Icon name="pin" size={15} />
            {r.room}
          </span>
        </span>
      ))}
    </span>
  );
}