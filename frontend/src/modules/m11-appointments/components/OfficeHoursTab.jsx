import { useState } from 'react';
import { Button, ConfirmDialog, EmptyState, IconButton, PageState, Skeleton, useToast } from '../../../components/ui';
import { useApi } from '../../../hooks';
import { errorMessage } from '../../../api/client';
import { fetchOfficeHours, removeOfficeHour } from '../api';
import { addDays, longDay, plural, weekLabel } from '../dates';
import OfficeHoursGrid from './OfficeHoursGrid';

/**
 * Office hours tab: one GUC week of the advisor's times. ‹ week › on the left, the counts on the right, then the grid
 * (days down the side, times across) and its legend. A free future time can be removed (ConfirmDialog).
 * week: "YYYY-MM-DD" from the URL ('' = this week); reload: bump to refetch.
 */
export default function OfficeHoursTab({ week, onWeek, reload, onAdd }) {
  const toast = useToast();
  const q = useApi((signal) => fetchOfficeHours(week, signal), [week, reload]);
  const [removing, setRemoving] = useState(null); // the slot to remove
  const [busy, setBusy] = useState(false);

  const confirmRemove = async () => {
    setBusy(true);
    try {
      await removeOfficeHour(removing._id);
      toast('Time removed');
      setRemoving(null);
      q.retry();
    } catch (err) {
      toast(errorMessage(err), { tone: 'danger' });
    } finally {
      setBusy(false);
    }
  };

  return (
    <PageState request={q} skeleton={<OfficeHoursSkeleton />}>
      {(data) => (
        <>
          <div className="ap-weekbar">
            <div className="ap-weekbar__nav">
              <IconButton icon="chevLeft" label="Previous week" onClick={() => onWeek(addDays(data.weekStart, -7))} />
              <span className="ap-weekbar__label">{weekLabel(data.weekStart, data.weekEnd)}</span>
              <IconButton icon="chevRight" label="Next week" onClick={() => onWeek(addDays(data.weekStart, 7))} />
            </div>
            {data.counts.total > 0 && (
              <span className="ap-weekbar__counts">
                {plural(data.counts.total, 'time')} · {data.counts.booked} booked · {data.counts.free} free · {data.counts.past} past
              </span>
            )}
          </div>

          {data.items.length === 0 ? (
            <EmptyState
              icon="calendar"
              title="No office hours this week"
              description="Add times your students can book with you."
              action={
                <Button icon="plus" onClick={onAdd}>
                  Add office hours
                </Button>
              }
            />
          ) : (
            <>
              <OfficeHoursGrid weekStart={data.weekStart} slots={data.items} onRemove={setRemoving} />
              <div className="ot-legend ap-legend" aria-label="Legend">
                <span className="ot-legend__item"><span className="ot-legend__swatch ap-swatch--booked" />Booked</span>
                <span className="ot-legend__item"><span className="ot-legend__swatch ap-swatch--free" />Free</span>
                <span className="ot-legend__item"><span className="ot-legend__swatch ap-swatch--past" />Past</span>
              </div>
            </>
          )}

          <ConfirmDialog
            open={Boolean(removing)}
            onClose={() => setRemoving(null)}
            onConfirm={confirmRemove}
            loading={busy}
            title="Remove this time?"
            confirmLabel="Remove time"
          >
            {removing && `${longDay(removing.date)}, ${removing.from}–${removing.to}. Students can no longer book it.`}
          </ConfirmDialog>
        </>
      )}
    </PageState>
  );
}

function OfficeHoursSkeleton() {
  return (
    <div role="status" aria-busy="true" aria-label="Loading office hours" className="ap-skel">
      <div className="ap-weekbar">
        <Skeleton width={220} height={32} />
        <Skeleton width={260} height={14} />
      </div>
      <Skeleton width="100%" height={360} radius="var(--radius-card)" />
    </div>
  );
}
