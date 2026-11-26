import { useCallback, useEffect, useMemo, useState } from 'react';
import { Link, useSearchParams } from 'react-router-dom';
import api, { errorMessage } from '../../../api/client';
import { Alert, Button, Card, EmptyState, PageHeader, Spinner, useToast } from '../../../components/ui';
import { useAuth } from '../../../context/AuthContext';
// Req 116 (Module 2): calendar sync is a pop-up opened from this page
import CalendarSyncModal, { hasCalendarResult } from '../../m02-notifications/components/CalendarSyncModal';
// The week: the SAME grid the advisor sees on /advising-students/:id (Module 8's WeekGrid)
import WeekGrid from '../../m08-templates/components/WeekGrid';
import { RegisteredCoursesCard, RegisteredCoursesRow } from '../components/MyWeekPanels';
import { buildWeek } from '../myWeek';
// Advising students: the registered courses above the week, change requests beside and under it (reqs 32, 40-42)
import { MyChangeRequests, RequestChangeNote, groupOf } from '../components/AdvisingScheduleParts';
import { fetchMySlotChanges } from '../../m07-offerings/api';
import RequestChangeModal from '../../m07-offerings/components/RequestChangeModal';
import '../my-week.css';

/**
 * MODULE 9, reqs 31-33 and 49: "Weekly schedule" for Normal and Advising Students. It replaces the former Weekly
 * schedule and Registered courses pages (and a course's details page): /my-courses and /my-courses/:id now land here.
 * The title is the shared PageHeader; the week is in one card with the term / group / review status on its head line,
 * drawn with the advisor's own grid (Module 8's WeekGrid, as on /advising-students/:id): code, LEC/TUT/LAB, name,
 * room, striped "Day off" rows, the same course colours. A class is a button (WeekGrid's optional onPick); the
 * selected course is outlined (highlightKeys); a class with a pending change says "Change pending" (optional note).
 *  - 31: the week (GUC slots across, days down)
 *  - 32: registered courses with their credit hours and the total, beside the week
 *  - 33: select a course (a class in the week or a row beside it; ?course=<id>): its lecture, tutorial and lab are
 *        outlined in the week and the row shows its instructors. Days off are rows in the week itself.
 *  - 49: print / download PDF once the schedule is processed; 116: sync it to Google Calendar
 * Advising students get the same layout, plus reqs 40-42: while changes are open, clicking a class highlights its course
 * AND opens Module 7's RequestChangeModal for that lecture / tutorial / lab (a class with a pending request says so
 * instead); a small "Request a change" note sits under Registered courses; "Change requests" under the week lists the
 * pending ones (Withdraw) and the answered ones collapsed (req 41: status and the Advisor / Coordinator response).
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


const TYPE_NAME = { lecture: 'lecture', tutorial: 'tutorial', lab: 'lab' };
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
  const [picked, setPicked] = useState(null); // advising: the class whose change pop-up is open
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
  // The course whose classes are highlighted (?course=). Normal: the first course by default (unchanged). Advising:
  // none until one is clicked, so the first click on a class isn't confused with a pre-selected course.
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
        <PageHeader title="Weekly schedule" />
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
        <PageHeader title="Weekly schedule" />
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

  const processed = schedule.status === 'processed';
  // The card's head line. Normal: term and group only. Advising: term and where the schedule is (ready for review / processed).
  const termLine = [
    schedule.term ? `${schedule.term.season} ${schedule.term.academicYear}` : null,
    !isAdvising && user?.student?.studyGroup ? `Group ${user.student.studyGroup}` : null,
    isAdvising ? (processed ? (schedule.processedAt ? `processed ${day(schedule.processedAt)}` : 'processed') : 'ready for your review') : null,
  ]
    .filter(Boolean)
    .join(' · ');

  const flagOf = (session) => (groupOf(slotData, session)?.pendingRequestId ? 'Change pending' : null);
  // Advising: a click highlights the course; while changes are open it also opens the change pop-up (req 40)
  const pickClass = (session) => {
    select(session.courseId);
    if (!slotData?.schedule?.canRequest) return;
    const item = groupOf(slotData, session);
    if (!item) return;
    if (item.pendingRequestId) {
      toast(`You already asked to change this ${TYPE_NAME[session.type]}. You can withdraw it under Change requests.`, { icon: 'info' });
      document.getElementById('m09-change-requests')?.scrollIntoView({ behavior: 'smooth', block: 'start' });
      return;
    }
    setPicked({ key: session.key, item });
  };

  // The week in WeekGrid's shape: the course colour (tone 1-5 -> color 0-4, the advisor's order too), every class of a
  // course shares its groupKey so the selected course is outlined, a click selects (normal) or picks (advising), and
  // advising classes with a pending request get "Change pending" under the name.
  const gridSessions = week.sessions.map((s) => ({
    day: s.day,
    startTime: s.startTime,
    endTime: s.endTime,
    room: s.room,
    code: s.code,
    name: s.name,
    type: s.type,
    color: s.tone - 1,
    groupKey: s.courseId,
    onPick: () => (isAdvising ? pickClass(s) : select(s.courseId)),
    note: isAdvising ? flagOf(s) ?? undefined : undefined,
  }));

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
        title="Weekly schedule"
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

      {/* ONE full-width card: the top row (term · status, and for advising students the "Changes are closed" /
          "Click a class to request a change" line), the week, then the registered courses under a hairline */}
      <Card className="m09-weekcard">
        <div className="m09-weekcard__head">
          {termLine && <span className="m09-weekcard__meta">{termLine}</span>}
          {isAdvising && <RequestChangeNote slotData={slotData} />}
        </div>
        <div className="m09-weekcard__grid">
          <WeekGrid sessions={gridSessions} showRooms highlightKeys={selectedId ? [selectedId] : []} />
        </div>
        <RegisteredCoursesRow courses={week.courses} selectedId={selectedId} onSelect={select} />
      </Card>

      {isAdvising && <MyChangeRequests sectionId="m09-change-requests" requests={slotData?.requests ?? []} onChanged={loadSlotChanges} />}
      {isAdvising && (
        <RequestChangeModal open={Boolean(picked)} group={picked?.item ?? null} onClose={() => setPicked(null)} onSent={loadSlotChanges} />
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
          .m09-weekcard__grid {
            overflow: visible !important;
          }
          /* Force background colors to print */
          .ot-sched__block, .ot-sched__off, .ot-sched__day, .ot-sched__cell, .ot-sched__slot, .m09-regrow__item, .m09-regrow__bar, .m09-total {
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
