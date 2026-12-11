import { useCallback, useEffect, useMemo, useState } from 'react';
import { Link, useSearchParams } from 'react-router-dom';
import api, { errorMessage } from '../../../api/client';
import { Alert, Button, Card, EmptyState, PageHeader, Spinner, useToast } from '../../../components/ui';
import { useAuth } from '../../../context/AuthContext';
// Req 116 (Module 2): calendar sync is a pop-up opened from this page
import CalendarSyncModal, { hasCalendarResult } from '../../m02-notifications/components/CalendarSyncModal';
// The week: the SAME grid the advisor sees on /advising-students/:id (Module 8's WeekGrid)
import WeekGrid from '../../m08-templates/components/WeekGrid';
import { RegisteredCoursesCard } from '../components/MyWeekPanels';
import { buildWeek } from '../myWeek';
// Advising students: the Request-a-change note beside the week, pending / past requests in header pop-ups (reqs 40-42)
import { RequestsModal, RequestChangeNote, groupOf } from '../components/AdvisingScheduleParts';
import { fetchMySlotChanges } from '../../m07-offerings/api';
import RequestChangeModal from '../../m07-offerings/components/RequestChangeModal';
import { assistTarget } from '../../../assistant/driver/assistId';
import '../my-week.css';

/**
 * MODULE 9, reqs 31-33 and 49: "Weekly schedule" for Normal and Advising Students. It replaces the former Weekly
 * schedule and Registered courses pages (and a course's details page): /my-courses and /my-courses/:id now land here.
 * The title is the shared PageHeader; ONE card (down to the bottom of the page) holds the week, with the term / group /
 * review status on its head line, and, beyond a faint vertical hairline, the registered courses (and, advising, the
 * Request-a-change note). The week is drawn with the advisor's own grid (Module 8's WeekGrid, as on /advising-students/:id): code, LEC/TUT/LAB, name,
 * room, striped "Day off" rows, the same course colours. A class is a button (WeekGrid's optional onPick); the
 * selected course is outlined (highlightKeys); a class with a pending change says "Change pending" (optional note).
 *  - 31: the week (GUC slots across, days down)
 *  - 32: registered courses with their credit hours and the total, beside the week
 *  - 33: select a course (a class in the week or a row beside it; ?course=<id>): its lecture, tutorial and lab are
 *        outlined in the week and the row shows its instructors. Days off are rows in the week itself.
 *  - 49: print / download PDF once the schedule is processed; 116: sync it to Google Calendar
 * Advising students get the same layout, plus reqs 40-42: while changes are open, clicking a class highlights its course
 * AND opens Module 7's RequestChangeModal for that lecture / tutorial / lab (a class with a pending request says so
 * instead, and opens Pending requests); a small "Request a change" note sits under Registered courses. Header buttons:
 * before processing "Pending requests · N" (inline Withdraw, req 42) and "Past requests · N" (req 41: status and the
 * Advisor / Coordinator response), each its own pop-up; once processed only "Past requests" beside Sync calendar /
 * Print / Download PDF (req 81: no new requests after processing). Normal students get no request buttons.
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
const day = (d) => new Date(d).toLocaleDateString('en-GB', { day: 'numeric', month: 'short', year: 'numeric' , timeZone: 'Africa/Cairo' });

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
  const [requestsOpen, setRequestsOpen] = useState(null); // advising: 'pending' | 'past' (the open request pop-up) or null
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

  // Req 49: Print and Download PDF use the same "paper" sheet: a small header (student name, "Weekly schedule",
  // term · group) and a copy of the week grid, nothing else (no Registered courses, notes or buttons).
  const paperLine = [
    schedule?.term ? `${schedule.term.season} ${schedule.term.academicYear}` : null,
    user?.student?.studyGroup ? `Group ${user.student.studyGroup}` : null,
  ]
    .filter(Boolean)
    .join(' · ');
  const buildPaper = useCallback(() => {
    const grid = document.querySelector('.m09-weekcard__grid .ot-sched');
    if (!grid) return null;
    const el = (tag, className, text) => {
      const node = document.createElement(tag);
      node.className = className;
      if (text) node.textContent = text;
      return node;
    };
    const paper = el('div', 'm09-paper');
    const head = el('div', 'm09-paper__head');
    const who = el('div', 'm09-paper__who');
    who.append(el('span', 'm09-paper__name', user?.fullName), el('span', 'm09-paper__title', 'Weekly schedule'));
    head.append(who);
    if (paperLine) head.append(el('span', 'm09-paper__meta', paperLine));
    paper.append(head, grid.cloneNode(true));
    return paper;
  }, [user, paperLine]);

  // Print (the button or Ctrl/Cmd+P): show only the paper sheet while the print dialog is open
  useEffect(() => {
    if (!schedule) return undefined;
    let paper = null;
    const before = () => {
      if (paper) return; // beforeprint can fire twice; keep ONE sheet
      paper = buildPaper();
      if (!paper) return;
      document.body.appendChild(paper);
      document.body.classList.add('m09-printing');
    };
    const after = () => {
      paper?.remove();
      paper = null;
      document.body.classList.remove('m09-printing');
    };
    window.addEventListener('beforeprint', before);
    window.addEventListener('afterprint', after);
    return () => {
      window.removeEventListener('beforeprint', before);
      window.removeEventListener('afterprint', after);
      after();
    };
  }, [schedule, buildPaper]);

  // Loading / error: the same page frame, one card down to the bottom of the page with its content centred
  if (loading) {
    return (
      <div className="m09-myweek">
        <PageHeader title="Weekly Schedule" />
        <Card className="m09-fillcard">
          <Spinner />
        </Card>
      </div>
    );
  }
  if (error) {
    return (
      <div className="m09-myweek">
        <PageHeader title="Weekly Schedule" />
        <Card className="m09-fillcard">
          <Alert tone="danger" title="Could not load your schedule">
            {error}
          </Alert>
        </Card>
        {calendarModal}
      </div>
    );
  }

  if (!schedule) {
    const empty = updating ? NO_SCHEDULE.updating : (NO_SCHEDULE[user?.student?.studentType] ?? NO_SCHEDULE.normal);
    return (
      <div className="m09-myweek">
        <PageHeader title="Weekly Schedule" />
        {/* no schedule / advisor updating: the card fills the page down to the bottom, the message centred in it */}
        <Card className="m09-fillcard">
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

  const requests = slotData?.requests ?? [];
  const pendingCount = requests.filter((r) => r.status === 'pending').length;
  const pastCount = requests.length - pendingCount;
  const counted = (label, n) => (n > 0 ? `${label} · ${n}` : label);
  const flagOf = (session) => (groupOf(slotData, session)?.pendingRequestId ? 'Change pending' : null);
  // Advising: a click highlights the course; while changes are open it also opens the change pop-up (req 40)
  const pickClass = (session) => {
    select(session.courseId);
    if (!slotData?.schedule?.canRequest) return;
    const item = groupOf(slotData, session);
    if (!item) return;
    if (item.pendingRequestId) {
      // already asked: open Pending requests, where it can be withdrawn
      toast(`You already asked to change this ${TYPE_NAME[session.type]}. You can withdraw it in Pending requests.`, { icon: 'info' });
      setRequestsOpen('pending');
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
    // The same paper sheet as Print, laid out off-screen (hidden; html2canvas makes its own copy visible), then
    // drawn onto ONE A4 landscape page, as wide as the margins allow
    const paper = buildPaper();
    if (!paper) {
      toast('The PDF could not be created: the schedule is not on the page.', { tone: 'danger' });
      return;
    }
    paper.dataset.pdf = 'true';
    document.body.appendChild(paper);
    try {
      const [{ default: html2canvas }, { jsPDF }] = await Promise.all([import('html2canvas'), import('jspdf')]);
      const canvas = await html2canvas(paper, {
        scale: 2,
        useCORS: true,
        logging: false,
        onclone: (copy) => {
          const sheet = copy.querySelector('.m09-paper[data-pdf]');
          if (!sheet) return;
          Object.assign(sheet.style, { visibility: 'visible', zIndex: 'auto' });
          // html2canvas draws each icon as an image, where "currentColor" is lost: give it the real colour
          sheet.querySelectorAll('svg').forEach((svg) => svg.setAttribute('stroke', copy.defaultView.getComputedStyle(svg).color));
        },
      });
      const pdf = new jsPDF({ orientation: 'landscape', unit: 'mm', format: 'a4' });
      const pageW = pdf.internal.pageSize.getWidth();
      const pageH = pdf.internal.pageSize.getHeight();
      const margin = 10;
      let w = pageW - 2 * margin;
      let h = (w * canvas.height) / canvas.width;
      if (h > pageH - 2 * margin) {
        h = pageH - 2 * margin;
        w = (h * canvas.width) / canvas.height;
      }
      pdf.addImage(canvas.toDataURL('image/png'), 'PNG', (pageW - w) / 2, margin, w, h);
      pdf.save(`my-schedule-${new Date().toISOString().split('T')[0]}.pdf`);
    } catch (err) {
      toast(`The PDF could not be created: ${errorMessage(err)}`, { tone: 'danger' });
    } finally {
      paper.remove();
    }
  };

  return (
    <div className="ot-page m09-myweek">
      <PageHeader
        title="Weekly Schedule"
        actions={
          (isAdvising || processed) && (
            <>
              {/* Advising (reqs 41-42): before processing, Pending + Past requests; once processed only Past requests
                  (req 81: no new requests after processing). Each opens its own pop-up. */}
              {isAdvising && !processed && (
                <Button variant="secondary" icon="clock" onClick={() => setRequestsOpen('pending')} {...assistTarget('week.pending')}>
                  {counted('Pending requests', pendingCount)}
                </Button>
              )}
              {isAdvising && (
                <Button variant="secondary" icon="file" onClick={() => setRequestsOpen('past')} {...assistTarget('week.past')}>
                  {counted('Past requests', pastCount)}
                </Button>
              )}
              {processed && (
                <>
                  {/* Req 116: syncing is an action on the schedule, not a place of its own */}
                  <Button variant="secondary" icon="upDown" onClick={() => setCalendarOpen(true)} {...assistTarget('week.calendar')}>
                    Sync calendar
                  </Button>
                  <Button onClick={handlePrint} variant="secondary" icon="printer">
                    Print
                  </Button>
                  <Button onClick={handleDownloadPdf} variant="primary" icon="download">
                    Download PDF
                  </Button>
                </>
              )}
            </>
          )
        }
      />

      {/* ONE card down to the bottom of the page: the week (term · status on top, then the grid) | a faint vertical
          hairline | the registered courses, then (advising) the Request-a-change / "Changes are closed" note */}
      <Card className="m09-weekcard">
        <div className="m09-weekcard__main">
          {termLine && (
            <div className="m09-weekcard__head">
              <span className="m09-weekcard__meta">{termLine}</span>
            </div>
          )}
          <div className="m09-weekcard__grid">
            <WeekGrid sessions={gridSessions} showRooms highlightKeys={selectedId ? [selectedId] : []} assistPrefix="week.slot" />
          </div>
        </div>
        <div className="m09-weekcard__side">
          <RegisteredCoursesCard
            plain
            courses={week.courses}
            selectedId={selectedId}
            onSelect={select}
            bachelor={
              schedule.bachelorProject?.season
                ? { term: schedule.term ? `${schedule.term.season} ${schedule.term.academicYear}` : schedule.bachelorProject.season, hours: schedule.bachelorProject.creditHours ?? null }
                : null
            }
          />
          {/* reqs 87, 91, 92: an approved extra-hours course stays hidden until the student pays or defers it (the server
              leaves it out of the grid, the courses, the total, Print / PDF); one muted line says where to settle it */}
          {schedule.unsettledExtraHours > 0 && (
            <p className="m09-ehnote">
              {schedule.unsettledExtraHours === 1 ? '1 extra-hours course' : `${schedule.unsettledExtraHours} extra-hours courses`} will appear here after you
              settle {schedule.unsettledExtraHours === 1 ? 'it' : 'them'} in <Link to="/my-extra-hours">Extra hours</Link>
            </p>
          )}
          {isAdvising && <RequestChangeNote slotData={slotData} />}
        </div>
      </Card>

      {isAdvising && (
        <>
          <RequestsModal kind="pending" open={requestsOpen === 'pending'} onClose={() => setRequestsOpen(null)} requests={requests} onChanged={loadSlotChanges} />
          <RequestsModal kind="past" open={requestsOpen === 'past'} onClose={() => setRequestsOpen(null)} requests={requests} onChanged={loadSlotChanges} />
        </>
      )}
      {isAdvising && (
        <RequestChangeModal open={Boolean(picked)} group={picked?.item ?? null} onClose={() => setPicked(null)} onSent={loadSlotChanges} />
      )}

      {calendarModal}
    </div>
  );
}
