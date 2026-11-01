import { useCallback, useEffect, useState } from 'react';
import { PageHeader, Card, SearchBar, DataTable, Button, Tag, Alert, Spinner, EmptyState } from '../../../components/ui';
import { errorMessage } from '../../../api/client';
import { GUC_SLOTS } from '../../../constants/enums';
import { fetchDrafts, fetchDraft } from '../api';
import ChooseGroupsDrawer from '../components/ChooseGroupsDrawer';

/**
 * MODULE 7, reqs 75-78 (Advisor / Coordinator): choose the groups of every course in advising students' drafts.
 *   left   the drafts to work on (an Advisor sees only their own students)
 *   right  the chosen student's courses with their lecture / tutorial / lab; "Choose groups" opens the drawer
 * Module 6's draft page can later open the same ChooseGroupsDrawer per course.
 */

const TYPES = [
  ['lecture', 'Lecture'],
  ['tutorial', 'Tutorial'],
  ['lab', 'Lab'],
];

/** "Lecture 1 · Sat Slot 1" for a chosen group (first session) */
function groupText(label, g) {
  const s = g.sessions[0];
  const slot = s && GUC_SLOTS.find((x) => x.start === s.startTime && x.end === s.endTime);
  const when = s ? ` · ${s.day.slice(0, 3)} ${slot ? `Slot ${slot.slot}` : s.startTime}${g.sessions.length > 1 ? ` +${g.sessions.length - 1}` : ''}` : '';
  return `${label} ${g.groupNumber}${when}`;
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

  const afterSave = (updated) => {
    setSchedule(updated);
    loadList(); // the "x of y courses ready" count changes
  };

  return (
    <>
      <PageHeader title="Assign groups" subtitle="Choose the lecture, tutorial and lab group of every course in an advising student’s draft schedule." />
      {error && <Alert tone="danger">{error}</Alert>}

      <div style={{ display: 'grid', gridTemplateColumns: 'minmax(260px, 1fr) minmax(0, 2.2fr)', gap: 'var(--space-4)', alignItems: 'start' }}>
        <Card>
          <div className="ot-col">
            <strong>{list.term ? `Drafts · ${list.term.name}` : 'Drafts'}</strong>
            <SearchBar value={search} onSearch={setSearch} placeholder="Search by student name or ID" />
            {listLoading ? (
              <Spinner />
            ) : list.items.length === 0 ? (
              <EmptyState icon="users" title={search ? 'No drafts match' : 'No drafts to work on'} description={search ? 'Try another name or ID.' : 'Drafts appear here once an advising student’s draft schedule is created.'} />
            ) : (
              <ul className="ot-col" style={{ gap: 6, listStyle: 'none', margin: 0, padding: 0 }} aria-label="Drafts">
                {list.items.map((d) => (
                  <li key={d._id}>
                    <button
                      type="button"
                      onClick={() => setSelectedId(d._id)}
                      aria-current={d._id === selectedId ? 'true' : undefined}
                      className={`ot-listitem ot-listitem--bordered${d._id === selectedId ? ' ot-listitem--selected' : ''}`}
                      style={{ width: '100%', textAlign: 'left', background: 'none', color: 'inherit', cursor: 'pointer' }}
                    >
                      <span className="ot-listitem__body">
                        <span className="ot-listitem__title">{d.student.fullName}</span>
                        <span className="ot-listitem__sub">{`${d.student.studentId} · ${d.student.major} · Semester ${d.student.semester}`}</span>
                        <span className="ot-listitem__sub">{`${d.completeCourses} of ${d.courseCount} courses ready`}</span>
                      </span>
                      {d.completeCourses === d.courseCount ? <Tag>Ready</Tag> : null}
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
            <div className="ot-col">
              <div className="ot-col" style={{ gap: 4 }}>
                <div className="ot-row">
                  <h2 style={{ margin: 0 }}>{schedule.student.fullName}</h2>
                  <Tag>Draft</Tag>
                </div>
                <span className="ot-muted">{`${schedule.student.studentId} · ${schedule.student.major} · Semester ${schedule.student.semester}`}</span>
                <span className="ot-muted">{`${schedule.completeCourses} of ${schedule.entries.length} courses have all their groups`}</span>
              </div>

              <DataTable
                caption="Courses in this draft"
                rows={schedule.entries.map((e) => ({ ...e, _id: e.course._id }))}
                columns={[
                  {
                    key: 'course',
                    header: 'Course',
                    render: (e) => (
                      <div>
                        <strong className="ot-mono">{e.course.code}</strong>
                        <div className="ot-muted">{e.course.name}</div>
                      </div>
                    ),
                  },
                  ...TYPES.map(([type, label]) => ({
                    key: type,
                    header: label,
                    render: (e) =>
                      !e.needs[type] ? (
                        <span className="ot-muted">—</span>
                      ) : e[type] ? (
                        groupText(label, e[type])
                      ) : (
                        <span style={{ color: 'var(--warning)' }}>Not chosen</span>
                      ),
                  })),
                  {
                    key: 'actions',
                    header: '',
                    render: (e) => (
                      <Button size="sm" variant={e.complete ? 'ghost' : 'primary'} icon={e.complete ? 'pencil' : 'plus'} onClick={() => setEditing(e.course)}>
                        {e.complete ? 'Change' : 'Choose groups'}
                      </Button>
                    ),
                  },
                ]}
              />
            </div>
          )}
        </Card>
      </div>

      <ChooseGroupsDrawer open={Boolean(editing)} scheduleId={schedule?._id} course={editing} onClose={() => setEditing(null)} onSaved={afterSave} />
    </>
  );
}