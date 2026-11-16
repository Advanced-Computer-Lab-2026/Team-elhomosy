import { useState, useEffect } from 'react';
import api, { errorMessage } from '../../../api/client';
import PageHeader from '../../../components/ui/PageHeader';
import { useToast } from '../../../components/ui/Toast';
import { Link, useSearchParams } from 'react-router-dom';
import { Alert, Button, Card, EmptyState, Spinner } from '../../../components/ui';
import { useAuth } from '../../../context/AuthContext';
import WeekGrid from '../../m08-templates/components/WeekGrid';
// Req 116 (Module 2): calendar sync is a pop-up opened from this page
import CalendarSyncModal, { hasCalendarResult } from '../../m02-notifications/components/CalendarSyncModal';
import { toWeekSessions } from '../schedule';

/** What to show when there is no schedule yet: who it is waiting for depends on the student type. */
const NO_SCHEDULE = {
  advising: {
    title: 'Schedule not uploaded yet',
    description: 'Your advisor has not uploaded your schedule yet. Your lectures, tutorials and labs will appear here once it is ready for your review.',
    links: [
      { to: '/my-courses', icon: 'book', label: 'Registered courses' },
      { to: '/preferences', icon: 'sliders', label: 'Scheduling preferences' },
    ],
  },
  // Req 82: the schedule was reopened (a draft again), so it is hidden until it is ready again.
  updating: {
    title: 'Your advisor is updating your schedule',
    description: 'Your schedule is being changed. It appears here again once your advisor marks it ready for your review.',
    links: [{ to: '/preferences', icon: 'sliders', label: 'Scheduling preferences' }],
  },
  normal: {
    title: 'No schedule assigned yet',
    description: "You are not in a study group yet. Your schedule is created from your group's standard schedule once the coordinator assigns you.",
    links: [{ to: '/my-courses', icon: 'book', label: 'Registered courses' }],
  },
};

export default function MySchedulePage() {
  const toast = useToast();
  const { user } = useAuth();
  const [schedule, setSchedule] = useState(null);
  const [updating, setUpdating] = useState(false); // req 82: the advisor is updating the schedule
  const [loading, setLoading] = useState(true);
  const [error, setError] = useState(null);
  // Req 116: Google sends the student back here (via /calendar-sync) with ?calendar=...: open the pop-up to show it.
  const [params] = useSearchParams();
  const [calendarOpen, setCalendarOpen] = useState(() => hasCalendarResult(params));
  const calendarModal = <CalendarSyncModal open={calendarOpen} onClose={() => setCalendarOpen(false)} />;

  useEffect(() => {
    async function fetchSchedule() {
      try {
        setLoading(true);
        const { data } = await api.get('/schedules/me');
        setSchedule(data.data);
        setUpdating(Boolean(data.updating));
      } catch (err) {
        const msg = errorMessage(err);
        setError(msg);
        toast(msg, { tone: 'danger' });
      } finally {
        setLoading(false);
      }
    }
    fetchSchedule();
  }, [toast]);

  if (loading) return <Spinner />;
  if (error) {
    return (
      <>
        <PageHeader title="My Weekly Schedule" subtitle="Your courses and time slots for the current term" />
        <Alert tone="danger" title="Could not load your schedule">{error}</Alert>
        {calendarModal}
      </>
    );
  }
  if (!schedule) {
    const empty = updating ? NO_SCHEDULE.updating : (NO_SCHEDULE[user?.student?.studentType] ?? NO_SCHEDULE.normal);
    return (
      <>
        <PageHeader title="My Weekly Schedule" subtitle="Your courses and time slots for the current term" />
        <Card>
          <EmptyState
            icon="calendar"
            title={empty.title}
            description={empty.description}
            action={
              <div className="ot-row" style={{ gap: 'var(--space-2)', justifyContent: 'center' }}>
                {empty.links.map((l) => (
                  <Button key={l.to} as={Link} to={l.to} icon={l.icon} size="sm">
                    {l.label}
                  </Button>
                ))}
              </div>
            }
          />
        </Card>
        {calendarModal}
      </>
    );
  }

  // Real GUC slot times (slot 1 = 08:15-09:45), shared with the staff view
  const finalSessions = toWeekSessions(schedule);

  const handlePrint = () => {
    window.print();
  };

  const handleDownloadPdf = async () => {
    try {
      const { default: html2canvas } = await import('html2canvas');
      const { jsPDF } = await import('jspdf');

      const element = document.querySelector('.ot-page');
      if (!element) throw new Error('Schedule element not found');

      // Create a temporary clone to apply print styles and hide actions
      const clone = element.cloneNode(true);
      clone.style.width = '1120px'; // Fixed width for A4 landscape approx
      clone.style.padding = '20px';
      clone.style.backgroundColor = 'white';

      // Hide the header buttons and the notification bell in the clone
      const actions = clone.querySelector('.ot-pagehead__actions');
      if (actions) actions.style.display = 'none';

      document.body.appendChild(clone);

      const canvas = await html2canvas(clone, {
        scale: 2, // Higher quality
        useCORS: true,
        logging: false,
      });

      document.body.removeChild(clone);

      const imgData = canvas.toDataURL('image/png');
      const pdf = new jsPDF({
        orientation: 'landscape',
        unit: 'px',
        format: [canvas.width, canvas.height]
      });

      pdf.addImage(imgData, 'PNG', 0, 0, canvas.width, canvas.height);
      pdf.save(`my-schedule-${new Date().toISOString().split('T')[0]}.pdf`);

    } catch (err) {
      const msg = `The PDF could not be created: ${errorMessage(err)}`;
      toast(msg, { tone: 'danger' });
    }
  };

  return (
    <div className="ot-page" style={{ display: 'flex', flexDirection: 'column', gap: 14 }}>
      {/* Print / Download sit in the header, on the same line as the notification bell */}
      <PageHeader
        title="My Weekly Schedule"
        subtitle="Your courses and time slots for the current term"
        actions={
          schedule.status === 'processed' && (
            <>
              {/* Req 116: syncing is an action on the schedule, not a place of its own */}
              <Button variant="secondary" icon="upDown" onClick={() => setCalendarOpen(true)}>
                Sync to Google Calendar
              </Button>
              <Button onClick={handlePrint} variant="secondary" icon="printer">
                Print schedule
              </Button>
              <Button onClick={handleDownloadPdf} variant="primary" icon="download">
                Download PDF
              </Button>
            </>
          )
        }
      />

      <div className="ot-schedule-container">
        <WeekGrid sessions={finalSessions} showRooms />
      </div>

      <style>{`
        @media print {
          /* Hide sidebar, navbar, and action buttons */
          nav, .ot-sidebar, .ot-header, .ot-footer, .ot-pagehead__actions {
            display: none !important;
          }

          .ot-page {
            padding: 0 !important;
            margin: 0 !important;
          }

          .ot-schedule-container {
            width: 100% !important;
            overflow: visible !important;
          }

          /* Force background colors to print */
          .ot-sched, .ot-sched__cell, .ot-sched__block {
            -webkit-print-color-adjust: exact !important;
            print-color-adjust: exact !important;
          }

          @page {
            size: A4 landscape;
            margin: 1cm;
          }
        }
      `}</style>
      {calendarModal}
    </div>
  );
}
