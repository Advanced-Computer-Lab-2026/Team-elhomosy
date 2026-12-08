import { useState } from 'react';
import { Navigate, useSearchParams } from 'react-router-dom';
import { Button, PageHeader, PageState, Skeleton } from '../../../components/ui';
import { useApi } from '../../../hooks';
import { fetchOfficeHours } from '../api';
import WeekCalendar from '../components/WeekCalendar';
import AddOfficeHoursModal from '../components/AddOfficeHoursModal';
import '../appointments.css';
import '../advisor-meetings.css';

/**
 * The advisor's Appointments page: one week of office hours as a calendar (meetings, free and past times).
 * A meeting opens its page (/appointments/meetings/:id). The week lives in the URL (?week=YYYY-MM-DD).
 * Old links (?tab=…, ?meeting=…) from the previous tabbed page still land in the right place.
 */
export default function AdvisorAppointmentsPage() {
  const [params, setParams] = useSearchParams();
  const week = params.get('week') ?? '';
  const [adding, setAdding] = useState(false);
  const [reload, setReload] = useState(0);
  const q = useApi((signal) => fetchOfficeHours(week, signal), [week, reload]);

  const legacyMeeting = params.get('meeting');
  if (legacyMeeting) return <Navigate to={`/appointments/meetings/${legacyMeeting}`} replace />;
  if (params.has('tab') || params.has('search')) {
    return <Navigate to={week ? `/appointments?week=${week}` : '/appointments'} replace />;
  }

  const setWeek = (w) => setParams(w ? { week: w } : {}, { replace: true });
  const onAdded = (result) => {
    setAdding(false);
    if (result.dates[0]) setWeek(result.dates[0]);
    setReload((n) => n + 1);
  };

  return (
    <>
      <PageHeader
        title="Appointments"
        subtitle="Your office hours this week. Click a meeting to open it."
        actions={
          <Button variant="primary" icon="plus" onClick={() => setAdding(true)}>
            Add office hours
          </Button>
        }
      />
      <div className="ap-panel wc-panel">
        <PageState request={q} skeleton={<CalendarSkeleton />}>
          {(data) => <WeekCalendar data={data} onWeek={setWeek} onToday={() => setWeek('')} onChanged={() => setReload((n) => n + 1)} onAdd={() => setAdding(true)} />}
        </PageState>
      </div>
      <AddOfficeHoursModal open={adding} onClose={() => setAdding(false)} onAdded={onAdded} />
    </>
  );
}

function CalendarSkeleton() {
  return (
    <div className="wc-skel" role="status" aria-busy="true" aria-label="Loading your week">
      <div className="wc-toolbar">
        <Skeleton width={300} height={36} />
        <Skeleton width={180} height={14} />
      </div>
      <Skeleton width="100%" height={380} radius="var(--radius-card)" />
    </div>
  );
}
