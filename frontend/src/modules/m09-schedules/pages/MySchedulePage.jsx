import { useState, useEffect } from 'react';
import api, { errorMessage } from '../../../api/client';
import PageHeader from '../../../components/ui/PageHeader';
import { useToast } from '../../../components/ui/Toast';
import { Button } from '../../../components/ui';
import { Icon } from '../../../components/ui';
import WeekGrid from '../../m08-templates/components/WeekGrid';

export default function MySchedulePage() {
  const toast = useToast();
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

  if (loading) return <div className="ot-loading">Loading your schedule...</div>;
  if (error) return <div className="ot-alert ot-alert--error">{error}</div>;
  if (!schedule) {
    return (
      <div className="ot-page">
        <PageHeader
          title="My Weekly Schedule"
          subtitle="Your courses and time slots for the current term"
        />
        <div className="ot-alert ot-alert--info" style={{ marginTop: '24px' }}>
          Your advisor hasn't published your schedule yet.
        </div>
      </div>
    );
  }

  const GUC_SLOTS = [
    { slot: 1, start: '08:00', end: '10:00' },
    { slot: 2, start: '10:00', end: '12:00' },
    { slot: 3, start: '12:00', end: '14:00' },
    { slot: 4, start: '14:00', end: '16:00' },
    { slot: 5, start: '16:00', end: '18:00' },
  ];

  const finalSessions = schedule?.courses.flatMap((course, courseIdx) =>
    course.slots.map(slot => {
      const slotConfig = GUC_SLOTS[slot.slot - 1] || GUC_SLOTS[0];
      return {
        day: slot.day,
        startTime: slotConfig.start,
        endTime: slotConfig.end,
        room: slot.room,
        code: course.courseCode,
        type: slot.type,
        color: courseIdx % 5,
      };
    })
  ) || [];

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
