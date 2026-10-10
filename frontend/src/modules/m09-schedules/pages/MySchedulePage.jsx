import { useState, useEffect } from 'react';
import api, { errorMessage } from '../../../api/client';
import PageHeader from '../../../components/ui/PageHeader';
import { useToast } from '../../../components/ui/Toast';
import { Link } from 'react-router-dom';
import { Alert, Button, Card, EmptyState, Icon, Spinner } from '../../../components/ui';
import { useAuth } from '../../../context/AuthContext';
import WeekGrid from '../../m08-templates/components/WeekGrid';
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
  const [loading, setLoading] = useState(true);
  const [error, setError] = useState(null);

  useEffect(() => {
    async function fetchSchedule() {
      try {
        setLoading(true);
        const { data } = await api.get('/schedules/me');
        setSchedule(data.data);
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
      </>
    );
  }
  if (!schedule) {
    const empty = NO_SCHEDULE[user?.student?.studentType] ?? NO_SCHEDULE.normal;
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

      // Hide the action buttons in the clone
      const actions = clone.querySelector('.ot-actions');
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
    <div className="ot-page">
      <PageHeader
        title="My Weekly Schedule"
        subtitle="Your courses and time slots for the current term"
      />

      <div className="ot-actions" style={{ display: 'flex', justifyContent: 'flex-end', gap: '12px', marginBottom: '24px' }}>
        {schedule.status === 'processed' && (
          <>
            <Button onClick={handlePrint} variant="secondary">
              <Icon name="printer" size={16} style={{ marginRight: '8px' }} />
              Print Schedule
            </Button>
            <Button onClick={handleDownloadPdf} variant="primary">
              <Icon name="download" size={16} style={{ marginRight: '8px' }} />
              Download PDF
            </Button>
          </>
        )}
      </div>

      <div className="ot-schedule-container">
        <WeekGrid sessions={finalSessions} showRooms />
      </div>

      <style>{`
        @media print {
          /* Hide sidebar, navbar, and action buttons */
          nav, .ot-sidebar, .ot-actions, .ot-header, .ot-footer, .ot-page-header-actions {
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
    </div>
  );
}
