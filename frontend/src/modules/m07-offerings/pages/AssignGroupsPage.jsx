import { useCallback, useEffect, useState } from 'react';
import { PageHeader, Card, SearchBar, Button, Badge, Alert, Spinner, EmptyState } from '../../../components/ui';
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
    <span role="progressbar" aria-valuemin={0} aria-valuemax={total} aria-valuenow={done} aria-label={`${done} of ${total} courses ready`} style={{ display: 'block', flex: 1, height, borderRadius: 999, background: 'var(--border)' }}>
      <span style={{ display: 'block', width: `${percent}%`, height, borderRadius: 999, background: 'var(--primary)' }} />
    </span>
  );
}

const chip = (tone) => ({
  padding: '4px 10px',
  borderRadius: 'var(--radius-xs)',
  fontSize: 12,
  fontWeight: 600,
  ...(tone === 'ok' ? { background: 'var(--success-bg)', color: 'var(--success)' } : { background: 'var(--warning-bg)', color: 'var(--warning)' }),
});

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
      <PageHeader title="Assign groups" subtitle="Choose the lecture, tutorial and lab of every course in your students’ draft schedules." />
      {error && <Alert tone="danger">{error}</Alert>}

      <div style={{ display: 'grid', gridTemplateColumns: 'minmax(260px, 1fr) minmax(0, 2.4fr)', gap: 'var(--space-4)', alignItems: 'start' }}>
        <Card>
          <div className="ot-col">
            <strong>{list.term ? `Drafts to finish · ${list.term.name}` : 'Drafts to finish'}</strong>
            <SearchBar value={search} onSearch={setSearch} placeholder="Search by name or student ID" />
            {listLoading ? (
              <Spinner />
            ) : list.items.length === 0 ? (
              <EmptyState icon="users" title={search ? 'No drafts match' : 'No drafts to finish'} description={search ? 'Try another name or ID.' : 'Drafts appear here once an advising student’s draft schedule is created.'} />
            ) : (
              <ul className="ot-col" style={{ gap: 8, listStyle: 'none', margin: 0, padding: 0 }} aria-label="Drafts">
                {list.items.map((d) => (
                  <li key={d._id}>
                    <button
                      type="button"
                      onClick={() => setSelectedId(d._id)}
                      aria-current={d._id === selectedId ? 'true' : undefined}
                      className={`ot-listitem ot-listitem--bordered${d._id === selectedId ? ' ot-listitem--selected' : ''}`}
                      style={{ width: '100%', textAlign: 'left', background: 'none', color: 'inherit', cursor: 'pointer' }}
                    >
                      <span className="ot-listitem__body" style={{ gap: 6 }}>
                        <span className="ot-listitem__title">{d.student.fullName}</span>
                        <span className="ot-listitem__sub">{`${d.student.studentId} · ${d.student.major} · Semester ${d.student.semester}`}</span>
                        <span className="ot-row" style={{ gap: 10 }}>
                          <ProgressBar done={d.completeCourses} total={d.courseCount} />
                          <span className="ot-muted" style={{ fontSize: 13 }}>{`${d.completeCourses} of ${d.courseCount}`}</span>
                        </span>
                      </span>
                    </button>
                  </li>
                ))}
              </ul>
            )}
          </div>
        </Card>

        <Card>
          {!schedule ? (
            <EmptyState icon="calendar" title="Select a draft" description="Pick a student on the left to choose their groups." />
          ) : (
            <div className="ot-col" style={{ gap: 18 }}>
              <div className="ot-row" style={{ justifyContent: 'space-between', alignItems: 'flex-start', flexWrap: 'wrap', gap: 16 }}>
                <div className="ot-col" style={{ gap: 4 }}>
                  <div className="ot-row">
                    <h2 style={{ margin: 0 }}>{schedule.student.fullName}</h2>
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

              <div className="ot-col" style={{ gap: 10, padding: '14px 16px', borderRadius: 'var(--radius-list)', background: 'var(--surface-alt)' }}>
                <div className="ot-row" style={{ justifyContent: 'space-between', flexWrap: 'wrap', gap: 12 }}>
                  <strong>{`${schedule.completeCourses} of ${entries.length} courses ready`}</strong>
                  <span className="ot-muted">{todo.length ? `Still to do: ${todo.map((e) => e.course.code).join(', ')}` : 'Every course has all its groups.'}</span>
                </div>
                <ProgressBar done={schedule.completeCourses} total={entries.length} height={8} />
                <span className="ot-muted">This is a draft. The student sees it only after it is marked Ready for Student Review.</span>
              </div>

              <div className="ot-col" style={{ gap: 10 }}>
                <strong>Courses</strong>
                {entries.map((e) => {
                  const missing = TYPES.filter((t) => e.needs[t] && !e[t]).length;
                  return (
                    <div key={e.course._id} className="ot-row" style={{ justifyContent: 'space-between', flexWrap: 'wrap', gap: 12, padding: '14px 16px', border: '1px solid var(--border)', borderRadius: 'var(--radius-list)' }}>
                      <div className="ot-col" style={{ gap: 6, minWidth: 0 }}>
                        <span>
                          <strong className="ot-mono">{e.course.code}</strong>
                          {` · ${e.course.name}`}
                        </span>
                        <span className="ot-row" style={{ gap: 6, flexWrap: 'wrap' }}>
                          {TYPES.filter((t) => e.needs[t]).map((t) =>
                            e[t] ? (
                              <span key={t} style={chip('ok')}>{`${TYPE_LABEL[t]} ${e[t].groupNumber} · ${whenShort(e[t].sessions)}`}</span>
                            ) : (
                              <span key={t} style={chip('todo')}>{`${TYPE_LABEL[t]}: not chosen`}</span>
                            )
                          )}
                        </span>
                      </div>
                      <div className="ot-row" style={{ gap: 10 }}>
                        <Badge tone={e.complete ? 'success' : 'warning'} dot={false}>
                          {e.complete ? 'All groups chosen' : `Needs ${missing} group${missing === 1 ? '' : 's'}`}
                        </Badge>
                        <Button size="sm" variant={e.complete ? 'ghost' : 'primary'} icon={e.complete ? 'pencil' : 'plus'} onClick={() => setEditing(e.course)}>
                          {e.complete ? 'Change' : 'Choose groups'}
                        </Button>
                      </div>
                    </div>
                  );
                })}
              </div>
            </div>
          )}
        </Card>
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