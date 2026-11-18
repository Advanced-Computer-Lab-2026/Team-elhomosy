import { useCallback, useEffect, useMemo, useState } from 'react';
import { Link, useSearchParams } from 'react-router-dom';
import api, { errorMessage } from '../../../api/client';
import { Alert, Button, Card, EmptyState, Icon, PageHeader, Spinner, useToast } from '../../../components/ui';
import { useAuth } from '../../../context/AuthContext';
// Req 116 (Module 2): calendar sync is a pop-up opened from this page
import CalendarSyncModal, { hasCalendarResult } from '../../m02-notifications/components/CalendarSyncModal';
import MyWeekGrid from '../components/MyWeekGrid';
import { CourseDetailsCard, RegisteredCoursesCard } from '../components/MyWeekPanels';
import { buildWeek, dayOffText, daysOff } from '../myWeek';
// Advising students: the registered courses above the week, change requests beside and under it (reqs 32, 40-42)
import { ChangeRequestPanel, CourseStrip, MyChangeRequests, groupOf } from '../components/AdvisingScheduleParts';
import { fetchMySlotChanges } from '../../m07-offerings/api';
import '../my-week.css';

/**
 * MODULE 9, reqs 31-33 and 49: "My week" for Normal and Advising Students. It replaces the former Weekly schedule
 * and Registered courses pages (and a course's details page): /my-courses and /my-courses/:id now land here.
 *  - 31: the week (GUC slots across, days down)
 *  - 32: registered courses with their credit hours and the total, beside the week
 *  - 33: the selected course's credit hours, instructors and sessions (click a class or a course; ?course=<id>)
 *  - 49: print / download PDF once the schedule is processed; 116: sync it to Google Calendar
 * Advising students (reqs 40-42 merged in): the registered courses are a strip of cards above the week, a class in the
 * week is picked to ask for a change in the panel beside it, and "My change requests" (with Withdraw) is underneath.
 * Without a visible schedule the page explains why (req 82: "Your advisor is updating your schedule") and still lists
 * the registered (in-progress) courses from the academic record.
 */

/** What to show when there is no schedule yet: who it is waiting for depends on the student type. */
const NO_SCHEDULE = {
  advising: {
    title: 'Schedule not uploaded yet',
    description: 'Your advisor has not uploaded your schedule yet. Your lectures, tutorials and labs will appear here once it is ready for your review.',
    links: [{ to: '/preferences', icon: 'sliders', label: 'Scheduling preferences' }],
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
    links: [],
  },
};

const BREADCRUMBS = [{ label: 'Home', to: '/' }, { label: 'My week' }];
const ADVISING_BREADCRUMBS = [{ label: 'Home', to: '/' }, { label: 'My schedule' }];

const day = (d) => new Date(d).toLocaleDateString('en-GB', { day: 'numeric', month: 'short', year: 'numeric' });

export default function MySchedulePage() {
  const toast = useToast();
  const { user } = useAuth();
  const [schedule, setSchedule] = useState(null);
  const [fallbackCourses, setFallbackCourses] = useState([]); // no visible schedule: in-progress courses (req 32)
  const [updating, setUpdating] = useState(false); // req 82: the advisor is updating the schedule
  const [loading, setLoading] = useState(true);
  const [error, setError] = useState(null);
  // Req 116: Google sends the student back here (via /calendar-sync) with ?calendar=...: open the pop-up to show it.
  const [params, setParams] = useSearchParams();
  const [calendarOpen, setCalendarOpen] = useState(() => hasCalendarResult(params));
  const calendarModal = <CalendarSyncModal open={calendarOpen} onClose={() => setCalendarOpen(false)} />;
  const isAdvising = user?.student?.studentType === 'advising';
  const [slotData, setSlotData] = useState(null); // advising: GET /offerings/my-slot-changes
  const [pickedKey, setPickedKey] = useState(null); // advising: the class picked for a change request
  const loadSlotChanges = useCallback(() => {
    if (!isAdvising) return;
    fetchMySlotChanges()
      .then(setSlotData)
      .catch(() => setSlotData(null)); // the week still shows; the panel says changes are closed
  }, [isAdvising]);
  useEffect(loadSlotChanges, [loadSlotChanges]);

  useEffect(() => {
    let alive = true;
    (async () => {
      try {
        setLoading(true);
        const { data } = await api.get('/schedules/me');
        if (!alive) return;
        setSchedule(data.data);
        setUpdating(Boolean(data.updating));
        if (!data.data && !data.updating) {
          // No schedule yet: still list the courses the student is registered for (academic record, req 32)
          const { data: res } = await api.get('/schedules/me/courses');
          if (alive) {
            setFallbackCourses((res.items ?? []).map((c) => ({ id: String(c.courseId), code: c.code, name: c.name, credits: c.credits })));
          }
        }
      } catch (err) {
        if (!alive) return;
        const msg = errorMessage(err);
        setError(msg);
        toast(msg, { tone: 'danger' });
      } finally {
        if (alive) setLoading(false);
      }
    })();
    return () => {
      alive = false;
    };
  }, [toast]);

  const week = useMemo(() => buildWeek(schedule), [schedule]);
  // Normal: a course is always selected (its details show below). Advising: none until one is clicked in the strip.
  const selectedId = week.courses.some((c) => c.id === params.get('course')) ? params.get('course') : isAdvising ? null : week.courses[0]?.id;
  const setParam = (key, value) =>
    setParams(
      (prev) => {
        const next = new URLSearchParams(prev);
        if (value) next.set(key, value);
        else next.delete(key);
        return next;
      },
      { replace: true }
    );
  const select = (courseId) => setParam('course', courseId);

  if (loading) return <Spinner />;
  if (error) {
    return (
      <>
        <PageHeader title="My week" breadcrumbs={BREADCRUMBS} />
        <Alert tone="danger" title="Could not load your schedule">
          {error}
        </Alert>
        {calendarModal}
      </>
    );
  }

  if (!schedule) {
    const empty = updating ? NO_SCHEDULE.updating : (NO_SCHEDULE[user?.student?.studentType] ?? NO_SCHEDULE.normal);
    return (
      <div className="m09-myweek">
        <PageHeader title="My week" subtitle="Your courses and time slots for the current term" breadcrumbs={BREADCRUMBS} />
        <Card>
          <EmptyState
            icon="calendar"
            title={empty.title}
            description={empty.description}
            action={
              empty.links.length ? (
                <div className="ot-row" style={{ gap: 'var(--space-2)', justifyContent: 'center' }}>
                  {empty.links.map((l) => (
                    <Button key={l.to} as={Link} to={l.to} icon={l.icon} size="sm">
                      {l.label}
                    </Button>
                  ))}
                </div>
              ) : null
            }
          />
        </Card>
        {!updating && fallbackCourses.length > 0 && (
          <RegisteredCoursesCard
            courses={fallbackCourses}
            note="These are the courses you are registered for. Their lecture, tutorial and lab times appear here once your schedule is ready."
          />
        )}
        {calendarModal}
      </div>
    );
  }

  const off = daysOff(week.sessions);
  const selected = week.courses.find((c) => c.id === selectedId) ?? null;
  const selectedSessions = week.sessions.filter((s) => s.courseId === selectedId);
  const processed = schedule.status === 'processed';
  const subtitle = [
    schedule.term ? `${schedule.term.season} ${schedule.term.academicYear}` : null,
    user?.student?.studentType === 'normal' && user?.student?.studyGroup ? `Group ${user.student.studyGroup}` : null,
    processed ? (schedule.processedAt ? `processed ${day(schedule.processedAt)}` : 'processed') : 'ready for your review',
  ]
    .filter(Boolean)
    .join(' · ');

  const picked = isAdvising ? week.sessions.find((x) => x.key === pickedKey) ?? null : null;
  const flagOf = (session) => (groupOf(slotData, session)?.pendingRequestId ? 'Change pending' : null);

  const handlePrint = () => window.print();

  const handleDownloadPdf = async () => {
    try {
      const { default: html2canvas } = await import('html2canvas');
      const { jsPDF } = await import('jspdf');

      const element = document.querySelector('.ot-page');
      if (!element) throw new Error('Schedule element not found');

      // A temporary clone with print styles, without the header buttons and the notification bell
      const clone = element.cloneNode(true);
      clone.style.width = '1120px'; // A4 landscape, approximately
      clone.style.padding = '20px';
      clone.style.backgroundColor = 'white';
      const actions = clone.querySelector('.ot-pagehead__actions');
      if (actions) actions.style.display = 'none';
      document.body.appendChild(clone);

      const canvas = await html2canvas(clone, { scale: 2, useCORS: true, logging: false });
      document.body.removeChild(clone);

      const pdf = new jsPDF({ orientation: 'landscape', unit: 'px', format: [canvas.width, canvas.height] });
      pdf.addImage(canvas.toDataURL('image/png'), 'PNG', 0, 0, canvas.width, canvas.height);
      pdf.save(`my-schedule-${new Date().toISOString().split('T')[0]}.pdf`);
    } catch (err) {
      toast(`The PDF could not be created: ${errorMessage(err)}`, { tone: 'danger' });
    }
  };

  return (
    <div className="ot-page m09-myweek">
      <PageHeader
        title={isAdvising ? 'My schedule' : 'My week'}
        subtitle={subtitle}
        breadcrumbs={isAdvising ? ADVISING_BREADCRUMBS : BREADCRUMBS}
        actions={
          processed && (
            <>
              {/* Req 116: syncing is an action on the schedule, not a place of its own */}
              <Button variant="secondary" icon="upDown" onClick={() => setCalendarOpen(true)}>
                Sync calendar
              </Button>
              <Button onClick={handlePrint} variant="secondary" icon="printer">
                Print
              </Button>
              <Button onClick={handleDownloadPdf} variant="primary" icon="download">
                Download PDF
              </Button>
            </>
          )
        }
      />

      {/* Advising: the registered courses as a strip above the week */}
      {isAdvising && <CourseStrip courses={week.courses} selectedId={selectedId} onSelect={select} />}

      {/* The week with the registered courses (Normal) or the change-request panel (Advising) beside it */}
      <div className="m09-layout">
        <div className="m09-layout__main">
          <Card className="m09-week-card">
            <MyWeekGrid
              sessions={week.sessions}
              selectedId={selectedId}
              onSelect={select}
              {...(isAdvising ? { onPick: (x) => setPickedKey(x.key === pickedKey ? null : x.key), pickedKey, flagOf } : {})}
            />
          </Card>
          <div className="m09-week-legend">
            {off.length > 0 && (
              <span>
                <Icon name="moon" size={13} />
                {dayOffText(off)}
              </span>
            )}
            <span>
              <Icon name="clock" size={13} />
              Cairo time · each class is one 90-minute session
            </span>
            <span>
              <Icon name="info" size={13} />
              {isAdvising ? 'Click a class to ask for a change' : 'Click a class or a course to see its details'}
            </span>
          </div>
        </div>
        {isAdvising ? (
          <ChangeRequestPanel
            picked={picked}
            slotData={slotData}
            onSent={() => {
              setPickedKey(null);
              loadSlotChanges();
            }}
          />
        ) : (
          <RegisteredCoursesCard courses={week.courses} selectedId={selectedId} onSelect={select} />
        )}
      </div>

      {isAdvising ? (
        <MyChangeRequests requests={slotData?.requests ?? []} onChanged={loadSlotChanges} />
      ) : (
        <CourseDetailsCard course={selected} sessions={selectedSessions} />
      )}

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
          .m09-week-scroll {
            overflow: visible !important;
          }
          /* Force background colors to print */
          .m09-layout {
            grid-template-columns: 1fr !important;
          }
          .m09-week__block, .m09-week__off, .m09-week__day, .m09-week__cell, .m09-courses__row, .m09-details, .m09-total {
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
