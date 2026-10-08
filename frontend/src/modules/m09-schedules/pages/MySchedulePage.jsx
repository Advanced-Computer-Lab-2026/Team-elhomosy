import { useState, useEffect } from 'react';
import api, { errorMessage } from '../../../api/client';
import PageHeader from '../../../components/ui/PageHeader';
import { useToast } from '../../../components/ui/Toast';

const DAYS = ['Monday', 'Tuesday', 'Wednesday', 'Thursday', 'Friday'];
const SLOTS = [1, 2, 3, 4, 5];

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

  return (
    <div className="ot-page">
      <PageHeader
        title="My Weekly Schedule"
        subtitle="Your courses and time slots for the current term"
        req="31, 49"
      />

      <div className="ot-schedule-container">
        <div className="ot-schedule-grid">
          {/* Time column */}
          <div className="ot-schedule-grid__time-col">
            <div className="ot-schedule-grid__cell ot-schedule-grid__cell--header">Time</div>
            {SLOTS.map(slot => (
              <div key={slot} className="ot-schedule-grid__cell ot-schedule-grid__cell--time">
                Slot {slot}
              </div>
            ))}
          </div>

          {/* Day columns */}
          {DAYS.map(day => (
            <div key={day} className="ot-schedule-grid__day-col">
              <div className="ot-schedule-grid__cell ot-schedule-grid__cell--header">{day}</div>
              {SLOTS.map(slot => {
                const course = schedule?.courses.find(c =>
                  c.slots.some(s => s.day === day && s.slot === slot)
                );

                const slotDetails = course?.slots.find(s => s.day === day && s.slot === slot);

                return (
                  <div key={slot} className="ot-schedule-grid__cell">
                    {course && (
                      <div className={`ot-schedule-card ot-schedule-card--${slotDetails?.type?.toLowerCase()}`}>
                        <div className="ot-schedule-card__code">{course.courseCode}</div>
                        <div className="ot-schedule-card__name">{course.courseName}</div>
                        <div className="ot-schedule-card__meta">
                          <span>{slotDetails?.room}</span>
                          <span>{slotDetails?.instructor}</span>
                        </div>
                      </div>
                    )}
                  </div>
                );
              })}
            </div>
          ))}
        </div>
      </div>

      <style>{`
        .ot-schedule-container {
          padding: 20px;
          overflow-x: auto;
        }
        .ot-schedule-grid {
          display: grid;
          grid-template-columns: 100px repeat(5, 1fr);
          gap: 1px;
          background: var(--border-color);
          border: 1px solid var(--border-color);
          min-width: 800px;
        }
        .ot-schedule-grid__cell {
          background: var(--bg-card);
          padding: 10px;
          min-height: 100px;
          display: flex;
          align-items: center;
          justify-content: center;
        }
        .ot-schedule-grid__cell--header {
          background: var(--secondary-bg);
          font-weight: bold;
          text-align: center;
          min-height: auto;
          padding: 15px;
          color: var(--text-main);
        }
        .ot-schedule-grid__cell--time {
          font-weight: 500;
          color: var(--text-muted);
          justify-content: flex-start;
        }
        .ot-schedule-card {
          width: 100%;
          height: 100%;
          padding: 8px;
          border-radius: 4px;
          font-size: 0.85rem;
          display: flex;
          flex-direction: column;
          gap: 4px;
          box-shadow: 0 2px 4px rgba(0,0,0,0.05);
          border-left: 4px solid var(--primary);
          background: var(--bg-card);
          color: var(--text-main);
        }
        .ot-schedule-card--lecture { border-left-color: var(--primary); background: var(--bg-secondary); }
        .ot-schedule-card--tutorial { border-left-color: var(--success); background: var(--bg-secondary); }
        .ot-schedule-card--lab { border-left-color: var(--warning); background: var(--bg-secondary); }

        .ot-schedule-card__code { font-weight: bold; color: var(--text-main); }
        .ot-schedule-card__name { font-size: 0.75rem; color: var(--text-muted); overflow: hidden; text-overflow: ellipsis; white-space: nowrap; }
        .ot-schedule-card__meta {
          margin-top: auto;
          font-size: 0.7rem;
          display: flex;
          justify-content: space-between;
          color: var(--text-muted);
        }
      `}</style>
    </div>
  );
}
