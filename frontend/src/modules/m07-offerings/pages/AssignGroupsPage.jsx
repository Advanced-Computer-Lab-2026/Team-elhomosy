import { useCallback, useEffect, useState } from 'react';
import { PageHeader, SearchBar, Button, Badge, Alert, Spinner, EmptyState } from '../../../components/ui';
import { errorMessage } from '../../../api/client';
import { fetchDrafts, fetchDraft } from '../api';
import { TYPE_LABEL, TYPE_SHORT, whenShort } from '../groupText';
import ChooseGroupsModal from '../components/ChooseGroupsModal';

/**
 * MODULE 7, reqs 75-78 (Advisor / Coordinator): finish advising students' drafts by choosing every course's
 * lecture, tutorial and lab group. The page is a to-do list:
 *   left   drafts with a progress bar (an Advisor sees only their own students)
 *   right  the student's progress, "Next: choose groups for ..." and each course with its groups as chips
 * "Choose groups" opens ChooseGroupsModal; "Save and next course" moves straight on to the next unfinished course.
 */

const TYPES = ['lecture', 'tutorial', 'lab'];

function ProgressBar({ done, total, height = 6 }) {
  const percent = total ? Math.round((done / total) * 100) : 0;
  return (
    <span role="progressbar" aria-valuemin={0} aria-valuemax={total} aria-valuenow={done} aria-label={`${done} of ${total} courses ready`} className="ot-cap__track" style={{ height }}>
      <span className="ot-cap__fill" style={{ width: `${percent}%` }} />
    </span>
  );
}


/** The student's classes in every course except `courseId`, for the week preview in the pop-up. */
function otherSessionsOf(schedule, courseId) {
  return schedule.entries
    .filter((e) => e.course._id !== courseId)
    .flatMap((e) => TYPES.filter((t) => e[t]).flatMap((t) => e[t].sessions.map((s) => ({ ...s, label: `${e.course.code} ${TYPE_SHORT[t]} ${e[t].groupNumber}` }))));
}

export default function AssignGroupsPage() {
  const [search, setSearch] = useState('');
  const [list, setList] = useState({ items: [], total: 0, term: null });
  const [listLoading, setListLoading] = useState(true);
  const [selectedId, setSelectedId] = useState(null);
  const [schedule, setSchedule] = useState(null);
  const [error, setError] = useState('');
  const [editing, setEditing] = useState(null); // the course whose groups are being chosen

  const loadList = useCallback(() => {
    setListLoading(true);
    fetchDrafts({ search })
      .then((res) => {
        setList(res);
        setSelectedId((id) => (id && res.items.some((i) => i._id === id) ? id : res.items[0]?._id ?? null));
      })
      .catch((err) => setError(errorMessage(err)))
      .finally(() => setListLoading(false));
  }, [search]);

  useEffect(loadList, [loadList]);

  useEffect(() => {
    if (!selectedId) {
      setSchedule(null);
      return undefined;
    }
    let cancelled = false;
    fetchDraft(selectedId)
      .then((s) => {
        if (!cancelled) setSchedule(s);
      })
      .catch((err) => {
        if (!cancelled) setError(errorMessage(err));
      });
    return () => {
      cancelled = true;
    };
  }, [selectedId]);

  const entries = schedule?.entries ?? [];
  const todo = entries.filter((e) => !e.complete);
  const position = editing ? entries.findIndex((e) => e.course._id === editing._id) : -1;
  // the next unfinished course AFTER this one in the list (never wrapping back to earlier ones)
  const nextAfter = (list, courseId) => list.slice(list.findIndex((e) => e.course._id === courseId) + 1).find((e) => !e.complete) ?? null;

  const afterSave = (updated, { goNext }) => {
    const current = updated ?? schedule;
    if (updated) {
      setSchedule(updated);
      loadList(); // the progress on the left changes
    }
    if (goNext) {
      const next = nextAfter(current.entries, editing._id);
      setEditing(next ? next.course : null);
    }
  };

  return (
    <>
      <PageHeader title="Assign groups" subtitle="Choose the lecture, tutorial and lab groups in your students’ draft schedules." />
      {error && <Alert tone="danger">{error}</Alert>}

      <div className="ot-split">
        <section className="ot-col" aria-label="Drafts to finish">
            <h2 className="ot-subtitle">{list.term ? `Drafts to finish · ${list.term.name}` : 'Drafts to finish'}</h2>
            <SearchBar value={search} onSearch={setSearch} placeholder="Search by name or student ID" />
            {listLoading ? (
              <Spinner />
            ) : list.items.length === 0 ? (
              <EmptyState icon="users" title={search ? 'No drafts match' : 'No drafts to finish'} description={search ? 'Try another name or ID.' : 'Drafts appear here once an advising student’s draft schedule is created.'} />
            ) : (
              <ul className="ot-col ot-gap-2 ot-list-reset ot-m0 ot-p0" aria-label="Drafts">
                {list.items.map((d) => (
                  <li key={d._id}>
                    <button
                      type="button"
                      onClick={() => setSelectedId(d._id)}
                      aria-current={d._id === selectedId ? 'true' : undefined}
                      className={`ot-listitem ot-listitem--bordered${d._id === selectedId ? ' ot-listitem--selected' : ''}`}
                    >
                      <span className="ot-listitem__body ot-gap-1">
                        <span className="ot-listitem__title">{d.student.fullName}</span>
                        <span className="ot-listitem__sub">{`${d.student.studentId} · ${d.student.major} · Semester ${d.student.semester}`}</span>
                        <span className="ot-row ot-gap-2">
                          <ProgressBar done={d.completeCourses} total={d.courseCount} />
                          <span className="ot-muted ot-text-sm">{`${d.completeCourses} of ${d.courseCount}`}</span>
                        </span>
                      </span>
                    </button>
                  </li>
                ))}
              </ul>
            )}
        </section>

        <section className="ot-col ot-gap-5" aria-label="Draft schedule">
          {!schedule ? (
            <EmptyState icon="calendar" title="Select a draft" description="Pick a student on the left to choose their groups." />
          ) : (
            <div className="ot-col ot-gap-4">
              <div className="ot-row ot-between ot-start ot-gap-4">
                <div className="ot-col ot-gap-1">
                  <div className="ot-row">
                    <h2 className="ot-section__title">{schedule.student.fullName}</h2>
                    <Badge tone="neutral" dot={false}>
                      Draft
                    </Badge>
                  </div>
                  <span className="ot-muted">{`${schedule.student.studentId} · ${schedule.student.major} · Semester ${schedule.student.semester}`}</span>
                </div>
                {todo[0] && (
                  <Button variant="primary" onClick={() => setEditing(todo[0].course)}>
                    {`Next: choose groups for ${todo[0].course.code}`}
                  </Button>
                )}
              </div>

              <div className="ot-col ot-gap-2">
                <div className="ot-row ot-between ot-gap-3">
                  <strong>{`${schedule.completeCourses} of ${entries.length} courses ready`}</strong>
                  <span className="ot-muted">{todo.length ? `Still to do: ${todo.map((e) => e.course.code).join(', ')}` : 'Every course has all its groups.'}</span>
                </div>
                <ProgressBar done={schedule.completeCourses} total={entries.length} height={8} />
                <span className="ot-muted ot-text-sm">The student sees it only after it is marked Ready for Student Review.</span>
              </div>

              <div className="ot-col ot-gap-2">
                <h3 className="ot-subtitle">Courses</h3>
                {entries.map((e) => {
                  const missing = TYPES.filter((t) => e.needs[t] && !e[t]).length;
                  return (
                    <div key={e.course._id} className="ot-row ot-between ot-course-row">
                      <div className="ot-col ot-gap-1 ot-minw0">
                        <span>
                          <strong className="ot-mono">{e.course.code}</strong>
                          {` · ${e.course.name}`}
                        </span>
                        <span className="ot-row ot-gap-1">
                          {TYPES.filter((t) => e.needs[t]).map((t) =>
                            e[t] ? (
                              <Badge key={t} tone="success" dot={false}>{`${TYPE_LABEL[t]} ${e[t].groupNumber} · ${whenShort(e[t].sessions)}`}</Badge>
                            ) : (
                              <Badge key={t} tone="warning" dot={false}>{`${TYPE_LABEL[t]}: not chosen`}</Badge>
                            )
                          )}
                        </span>
                      </div>
                      <div className="ot-row ot-gap-2">
                        <Badge tone={e.complete ? 'success' : 'warning'} dot={false}>
                          {e.complete ? 'All groups chosen' : `Needs ${missing} group${missing === 1 ? '' : 's'}`}
                        </Badge>
                        <Button size="sm" variant={e.complete ? 'ghost' : 'secondary'} icon={e.complete ? 'pencil' : 'plus'} onClick={() => setEditing(e.course)}>
                          {e.complete ? 'Change' : 'Choose groups'}
                        </Button>
                      </div>
                    </div>
                  );
                })}
              </div>
            </div>
          )}
        </section>
      </div>

      {schedule && editing && (
        <ChooseGroupsModal
          open
          scheduleId={schedule._id}
          course={editing}
          context={`${editing.name} · for ${schedule.student.fullName} · course ${position + 1} of ${entries.length}`}
          otherSessions={otherSessionsOf(schedule, editing._id)}
          hasNext={Boolean(nextAfter(entries, editing._id))}
          onClose={() => setEditing(null)}
          onSaved={afterSave}
        />
      )}
    </>
  );
}