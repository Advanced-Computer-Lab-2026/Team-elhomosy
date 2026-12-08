import { useState } from 'react';
import { useSearchParams } from 'react-router-dom';
import { Button, PageHeader, Tabs } from '../../../components/ui';
import { useApi } from '../../../hooks';
import OfficeHoursTab from '../components/OfficeHoursTab';
import AddOfficeHoursModal from '../components/AddOfficeHoursModal';
import MeetingsTab from '../components/MeetingsTab';
import { fetchMeetings } from '../meetingsApi';
import '../appointments.css';

const TABS = [
  { id: 'meetings', label: 'Meetings' },
  { id: 'office-hours', label: 'Office Hours' },
];

/**
 * The advisor's Appointments page: Meetings (with the advising brief) and Office hours.
 * The tab (?tab=office-hours) and the week (?week=YYYY-MM-DD) are kept in the URL, so refresh and back work.
 */
export default function AdvisorAppointmentsPage() {
  const [params, setParams] = useSearchParams();
  const tab = TABS.some((t) => t.id === params.get('tab')) ? params.get('tab') : 'meetings';
  const week = params.get('week') ?? '';
  const search = params.get('search') ?? '';
  const openId = params.get('meeting') ?? '';
  const [changed, setChanged] = useState(0); // bumped after a note or "missed", to reload the list
  const meetings = useApi((signal) => fetchMeetings(search, signal), [search, changed]);
  const counts = meetings.data?.counts;
  const [adding, setAdding] = useState(false);
  const [reload, setReload] = useState(0); // bumped after office hours are added or removed

  const update = (changes) =>
    setParams((p) => {
      const next = new URLSearchParams(p);
      Object.entries(changes).forEach(([k, v]) => (v ? next.set(k, v) : next.delete(k)));
      return next;
    });

  // after adding: show the office hours, on the week of the first new time
  const onAdded = (result) => {
    setAdding(false);
    update({ tab: 'office-hours', ...(result.dates[0] && { week: result.dates[0] }) });
    setReload((n) => n + 1);
  };

  return (
    <>
      <PageHeader
        title="Appointments"
        subtitle={counts ? `Your meetings and office hours. ${counts.studentsBooked} of your ${counts.students} students have booked.` : 'Your meetings and office hours.'}
        actions={
          <Button icon="plus" onClick={() => setAdding(true)}>
            Add office hours
          </Button>
        }
      />
      <Tabs
        label="Appointments"
        tabs={TABS.map((t) => (t.id === 'meetings' && counts ? { ...t, count: counts.open } : t))}
        value={tab}
        onChange={(id) => update({ tab: id === 'meetings' ? '' : id })}
      />
      {tab === 'meetings' ? (
        <MeetingsTab
          q={meetings}
          search={search}
          onSearch={(v) => update({ search: v })}
          openId={openId}
          onOpen={(id) => update({ meeting: id })}
          onChanged={() => setChanged((n) => n + 1)}
        />
      ) : (
        <div className="ap-panel">
          <OfficeHoursTab week={week} onWeek={(w) => update({ week: w })} reload={reload} onAdd={() => setAdding(true)} />
        </div>
      )}
      <AddOfficeHoursModal open={adding} onClose={() => setAdding(false)} onAdded={onAdded} />
    </>
  );
}
