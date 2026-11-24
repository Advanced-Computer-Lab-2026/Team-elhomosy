import { useCallback, useEffect, useMemo, useState } from 'react';
import { Link, useNavigate, useSearchParams } from 'react-router-dom';
import { Button, EmptyState, Icon, PageHeader, SearchBar, TriageLayout } from '../../../components/ui';
import { useAuth } from '../../../context/AuthContext';
import { errorMessage } from '../../../api/client';
import { fetchDrafts } from '../api';
import DraftDetail, { DraftSkeleton } from '../components/DraftDetail';
import '../assign-groups.css';

/**
 * MODULE 7, reqs 75-78 (Advisor / Coordinator): choose every course's lecture, tutorial and lab group in advising
 * students' drafts. One split panel (the shared TriageLayout):
 *   left   "Drafts · <term>", search, then READY FOR GROUPS (drafts with courses) and NEED COURSES FIRST (no courses:
 *          the row goes to that student's Choose courses page instead of opening here)
 *   right  the open draft (DraftDetail): the student's steps at the top, the courses opened in place, Mark ready
 * The page header never changes (h1 + bell), so nothing moves while loading.
 * The open draft lives in the URL (?schedule=<scheduleId>); the old ?open= and ?draft= links still work.
 * ?schedule= of a draft with no courses goes to its Choose courses page.
 */

const NEED_COURSES = '__need-courses'; // the right pane's "choose courses first" message (no real draft)
const LOADING = '__loading'; // the right pane's skeleton while the list loads
const hasCourses = (d) => d.courseCount > 0;
const isFinished = (d) => hasCourses(d) && d.completeCourses >= d.courseCount;
const isWide = () => typeof window === 'undefined' || !window.matchMedia?.('(max-width: 900px)').matches;

export default function AssignGroupsPage() {
  const [params, setParams] = useSearchParams();
  const navigate = useNavigate();
  const { user } = useAuth();
  const isCoordinator = user?.role === 'coordinator';
  const draftPage = useCallback((studentId) => (isCoordinator ? `/students/${studentId}/draft-schedule` : `/advising-students/${studentId}/draft-schedule`), [isCoordinator]);
  const [search, setSearch] = useState('');
  const [list, setList] = useState({ items: [], total: 0, term: null });
  const [loading, setLoading] = useState(true);
  const [error, setError] = useState('');
  const [reload, setReload] = useState(0);

  useEffect(() => {
    let cancelled = false;
    setLoading(true);
    setError('');
    fetchDrafts({ search })
      .then((res) => !cancelled && setList(res))
      .catch((err) => !cancelled && setError(errorMessage(err)))
      .finally(() => !cancelled && setLoading(false));
    return () => {
      cancelled = true;
    };
  }, [search, reload]);
  const refresh = useCallback(() => setReload((n) => n + 1), []);

  // Ready for groups (unfinished first, in the API's order), then Need courses first
  const ready = useMemo(() => {
    const withCourses = list.items.filter(hasCourses);
    return [...withCourses.filter((d) => !isFinished(d)), ...withCourses.filter(isFinished)];
  }, [list.items]);
  const needCourses = useMemo(() => list.items.filter((d) => !hasCourses(d)), [list.items]);
  const sorted = useMemo(() => [...ready, ...needCourses], [ready, needCourses]);

  // ---------------------------------------------------------------- selection (?schedule=<id>)
  const select = useCallback(
    (id, { replace = false } = {}) =>
      setParams(
        (prev) => {
          const next = new URLSearchParams(prev);
          if (id) next.set('schedule', id);
          else next.delete('schedule');
          return next;
        },
        { replace }
      ),
    [setParams]
  );
  // old links: ?open=<id> / ?draft=<id> -> ?schedule=<id>
  const legacy = params.get('open') ?? params.get('draft');
  useEffect(() => {
    if (!legacy) return;
    setParams(
      (prev) => {
        const next = new URLSearchParams(prev);
        next.set('schedule', legacy);
        next.delete('open');
        next.delete('draft');
        return next;
      },
      { replace: true }
    );
  }, [legacy, setParams]);
  const wanted = params.get('schedule');

  // ?schedule= of a draft with no courses -> its Choose courses page; nothing chosen -> the first draft ready for groups
  useEffect(() => {
    if (loading || legacy) return;
    if (wanted) {
      const d = list.items.find((x) => x._id === wanted);
      if (d && !hasCourses(d)) navigate(draftPage(d.student._id), { replace: true });
      return;
    }
    if (ready.length && isWide()) select(ready[0]._id, { replace: true });
  }, [loading, legacy, wanted, list.items, ready, navigate, draftPage, select]);

  const wantedItem = wanted ? list.items.find((x) => x._id === wanted) : null;
  // a schedule that is not in the list (e.g. no longer a draft) still opens on the right, read-only
  let openId = null;
  if (wanted && !(wantedItem && !hasCourses(wantedItem))) openId = wanted;
  else if (loading && isWide()) openId = LOADING;
  else if (!loading && !ready.length && needCourses.length && isWide()) openId = NEED_COURSES;

  const onOpen = (id) => {
    const d = list.items.find((x) => x._id === id);
    if (d && !hasCourses(d)) navigate(draftPage(d.student._id)); // no courses yet: choose them first
    else select(id);
  };

  // Marked ready: it is no longer a draft, so it leaves the list; open the next draft ready for groups.
  const onMarkedReady = (id) => {
    const nextId = ready.find((d) => d._id !== id)?._id ?? null;
    setList((cur) => ({ ...cur, items: cur.items.filter((d) => d._id !== id), total: Math.max(0, cur.total - 1) }));
    select(nextId, { replace: true });
    refresh();
  };

  const renderRow = (d) => {
    const left = d.courseCount - d.completeCourses;
    return {
      // "need courses first" rows are muted: they open the student's Choose courses page
      title: hasCourses(d) ? d.student.fullName : <span className="m07-ag-muted">{d.student.fullName}</span>,
      sub: `${d.student.studentId} · ${d.student.major} · Sem ${d.student.semester}`,
      meta: !hasCourses(d) ? (
        <span className="m07-ag-tochoose">Choose courses ›</span>
      ) : isFinished(d) ? (
        <span className="m07-ag-ready">
          <Icon name="check" size={13} />
          All groups chosen
        </span>
      ) : (
        `${left} course${left === 1 ? '' : 's'} left`
      ),
    };
  };

  const footer = loading && !sorted.length ? null : sorted.length ? `${ready.length} ready for groups · ${needCourses.length} need${needCourses.length === 1 ? 's' : ''} courses` : null;

  return (
    <div className="m07-assign">
      <PageHeader title="Assign groups" />

      <TriageLayout
        title={list.term ? `Drafts · ${list.term.name}` : 'Drafts'}
        search={<SearchBar value={search} onSearch={setSearch} placeholder="Search name or ID" shortcut={false} />}
        items={sorted}
        loading={loading}
        error={
          error ? (
            <span>
              {error}{' '}
              <Button size="sm" variant="secondary" onClick={refresh}>
                Try again
              </Button>
            </span>
          ) : null
        }
        openId={openId}
        onOpen={onOpen}
        renderRow={renderRow}
        groupOf={(d) => (hasCourses(d) ? `Ready for groups · ${ready.length}` : `Need courses first · ${needCourses.length}`)}
        footer={footer}
        placeholder="Pick a draft on the left to choose its groups."
        empty={
          search ? (
            <EmptyState icon="search" title="No drafts match" description="Try another name or student ID." action={<Button size="sm" onClick={() => setSearch('')}>Clear search</Button>} />
          ) : (
            <EmptyState
              icon="users"
              title="No drafts to finish"
              description="Drafts appear here once an advising student's draft schedule is started."
              action={
                <Button size="sm" iconRight="arrowRight" as={Link} to="/advising-schedules">
                  Advising schedules
                </Button>
              }
            />
          )
        }
      >
        {openId === LOADING ? (
          <DraftSkeleton />
        ) : openId === NEED_COURSES ? (
          <div className="m07-ag-need">
            <EmptyState icon="book" title="No drafts are ready for groups yet" description="Choose courses first. Groups are picked once a draft has courses." />
            <ul className="m07-ag-needlist">
              {needCourses.map((d) => (
                <li key={d._id}>
                  <span className="m07-ag-needlist__who">
                    <strong>{d.student.fullName}</strong>
                    <span className="ot-muted">{`${d.student.studentId} · ${d.student.major} · Sem ${d.student.semester}`}</span>
                  </span>
                  <Button size="sm" variant="secondary" as={Link} to={draftPage(d.student._id)}>
                    Choose courses ›
                  </Button>
                </li>
              ))}
            </ul>
          </div>
        ) : (
          openId && <DraftDetail key={openId} scheduleId={openId} user={user} onChanged={refresh} onMarkedReady={onMarkedReady} />
        )}
      </TriageLayout>
    </div>
  );
}
