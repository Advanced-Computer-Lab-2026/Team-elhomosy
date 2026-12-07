import { useState } from 'react';
import { useSearchParams } from 'react-router-dom';
import { Button, EmptyState, PageHeader, Tabs } from '../../../components/ui';
import OfficeHoursTab from '../components/OfficeHoursTab';
import AddOfficeHoursModal from '../components/AddOfficeHoursModal';
import '../appointments.css';

const TABS = [
  { id: 'meetings', label: 'Meetings' },
  { id: 'office-hours', label: 'Office hours' },
];

/**
 * The advisor's Appointments page: Meetings (next slice) and Office hours.
 * The tab (?tab=office-hours) and the week (?week=YYYY-MM-DD) are kept in the URL, so refresh and back work.
 */
export default function AdvisorAppointmentsPage() {
  const [params, setParams] = useSearchParams();
  const tab = TABS.some((t) => t.id === params.get('tab')) ? params.get('tab') : 'meetings';
  const week = params.get('week') ?? '';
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
        subtitle="Your meetings and office hours."
        actions={
          <Button icon="plus" onClick={() => setAdding(true)}>
            Add office hours
          </Button>
        }
      />
      <Tabs label="Appointments" tabs={TABS} value={tab} onChange={(id) => update({ tab: id === 'meetings' ? '' : id })} />
      <div className="ap-panel">
        {tab === 'meetings' ? (
          <EmptyState icon="calendar" title="No meetings yet" description="Meetings your students book appear here." />
        ) : (
          <OfficeHoursTab week={week} onWeek={(w) => update({ week: w })} reload={reload} onAdd={() => setAdding(true)} />
        )}
      </div>
      <AddOfficeHoursModal open={adding} onClose={() => setAdding(false)} onAdded={onAdded} />
    </>
  );
}
