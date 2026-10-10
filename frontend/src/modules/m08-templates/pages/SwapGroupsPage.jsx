import { useEffect, useMemo, useState } from 'react';
import { Alert, Badge, Button, Card, CardHeader, DataTable, EmptyState, KeyValue, Modal, NameCell, PageHeader, Spinner, Tag } from '../../../components/ui';
import { errorMessage } from '../../../api/client';
import { DAYS } from '../../../constants/enums';
import { fetchSwapDestinations } from '../api';
import { GROUP_FIELDS, TYPE_LABEL, sessionsText, shortDay, toCalendarSessions } from '../schedule';
import WeekGrid from '../components/WeekGrid';
import MiniWeek from '../components/MiniWeek';

/** Days off, earliest start and latest end of a group's week, to compare groups at a glance. */
function weekSummary(entries) {
  const sessions = toCalendarSessions(entries);
  const busy = new Set(sessions.map((s) => s.day));
  const starts = sessions.map((s) => s.startTime).sort();
  const ends = sessions.map((s) => s.endTime).sort();
  return {
    sessions,
    daysOff: DAYS.filter((d) => !busy.has(d)).map(shortDay),
    earliest: starts[0] ?? '—',
    latest: ends.at(-1) ?? '—',
  };
}

const formatDate = (d) => new Date(d).toLocaleDateString(undefined, { day: 'numeric', month: 'short', year: 'numeric' });
const daysOffText = (s) => (s.daysOff.length ? s.daysOff.join(', ') : 'None');

/** The swap period ends at the END of the deadline day (no deadline = still open). */
const swapClosed = (deadline) => {
  if (!deadline) return false;
  const end = new Date(deadline);
  end.setHours(23, 59, 59, 999);
  return Date.now() > end.getTime();
};

/**
 * Swap groups (Module 8, req 34, normal students): every study group the student could move to in a whole-schedule
 * swap (same term, same major and semester, exactly the same courses). Each card gives the week at a glance
 * (days off, earliest start, latest end, a mini week); "View full schedule" shows every class with its time and room.
 * "Desired" marks the groups the student would like; sending the swap request is not available yet (req 35).
 * After the swap deadline the groups can still be compared, but none can be marked as desired.
 */
export default function SwapGroupsPage() {
  const [data, setData] = useState(null);
  const [error, setError] = useState('');
  const [open, setOpen] = useState(null); // the group shown in full
  const [desired, setDesired] = useState(() => new Set());

  useEffect(() => {
    fetchSwapDestinations()
      .then(setData)
      .catch((err) => setError(errorMessage(err)));
  }, []);

  const current = data?.current;
  const groups = useMemo(() => (data?.groups ?? []).map((g) => ({ ...g, summary: weekSummary(g.entries) })), [data]);
  const courses = current?.entries.map((e) => e.course) ?? [];
  const closed = swapClosed(data?.term?.swapDeadline);

  const toggleDesired = (id) =>
    setDesired((cur) => {
      const next = new Set(cur);
      if (next.has(id)) next.delete(id);
      else next.add(id);
      return next;
    });

  return (
    <>
      <PageHeader title="Swap groups" subtitle="Compare the study groups you could move to: they have exactly the same courses as yours." />

      {error && <Alert tone="danger" title="Could not load the groups">{error}</Alert>}
      {!data && !error && <Spinner />}

      {data && !current && (
        <Card>
          <EmptyState
            icon="users"
            title="You're not in a study group yet"
            description="Once the coordinator assigns you to a group, the groups you could swap into appear here."
          />
        </Card>
      )}

      {current && (
        <>
          {/* Just which group they are in: their own timetable is on My Schedule */}
          <Card>
            <CardHeader title={`Your group: ${current.studyGroup}`} icon="users" action={
                data.term.swapDeadline ? (
                  closed ? (
                    <Badge tone="neutral">Swap closed {formatDate(data.term.swapDeadline)}</Badge>
                  ) : (
                    <Tag>Swap deadline {formatDate(data.term.swapDeadline)}</Tag>
                  )
                ) : null
              }
            />
            <div className="ot-row" style={{ gap: 'var(--space-2)' }}>
              <span className="ot-muted" style={{ fontSize: 14 }}>Your courses:</span>
              {courses.map((c) => (
                <Tag key={c.code}>{c.code}</Tag>
              ))}
            </div>
          </Card>

          {closed && (
            <Alert tone="warning" title="The swap deadline has passed">
              Swaps closed on {formatDate(data.term.swapDeadline)}. You can still compare the groups, but you can no longer mark one as desired.
            </Alert>
          )}

          <h2 style={{ margin: 0, fontSize: 18 }}>Eligible groups</h2>

          {groups.length === 0 ? (
            <Card>
              <EmptyState icon="swap" title="No other group has exactly your courses" description="There is no group you could swap into this term." />
            </Card>
          ) : (
            <div className="ot-grid ot-grid--2" style={{ gap: 'var(--space-4)', alignItems: 'start' }}>
              {groups.map((g) => {
                const isDesired = !closed && desired.has(g._id);
                return (
                  <Card key={g._id} style={isDesired ? { boxShadow: '0 0 0 2px var(--primary)' } : undefined}>
                    <CardHeader
                      title={`Group ${g.groupNumber} · ${g.studyGroup}`}
                      icon="users"
                      action={
                        closed ? null : (
                        <Button size="sm" variant={isDesired ? 'primary' : 'secondary'} icon={isDesired ? 'check' : 'plus'} onClick={() => toggleDesired(g._id)} aria-pressed={isDesired}>
                          {isDesired ? 'Desired' : 'Mark as desired'}
                        </Button>
                        )
                      }
                    />
                    <div className="ot-col" style={{ gap: 'var(--space-4)' }}>
                      <div className="ot-grid ot-grid--3">
                        <KeyValue label="Days off" icon="moon" value={daysOffText(g.summary)} />
                        <KeyValue label="Earliest start" icon="clock" value={g.summary.earliest} />
                        <KeyValue label="Latest end" icon="clock" value={g.summary.latest} />
                      </div>
                      <MiniWeek sessions={g.summary.sessions} courses={courses} />
                      <div className="ot-row" style={{ justifyContent: 'flex-end' }}>
                        <Button size="sm" icon="eye" onClick={() => setOpen(g)}>
                          View full schedule
                        </Button>
                      </div>
                    </div>
                  </Card>
                );
              })}
            </div>
          )}
        </>
      )}

      {/* The detailed view: every class with its course, type, time and room, then the course list */}
      <Modal
        open={Boolean(open)}
        onClose={() => setOpen(null)}
        icon="calendar"
        title={open ? `Group ${open.groupNumber} · ${open.studyGroup}` : ''}
        description={open ? `Days off: ${daysOffText(open.summary)} · Earliest start ${open.summary.earliest} · Latest end ${open.summary.latest}` : ''}
        width={1080}
      >
        {open && (
          <div className="ot-col" style={{ gap: 'var(--space-3)' }}>
            <WeekGrid sessions={open.summary.sessions} compact rowHeight={52} showRooms />
            <DataTable
              caption="Courses in this group"
              rows={open.entries}
              rowKey="offering"
              columns={[
                { key: 'course', header: 'Course', render: (e) => <NameCell name={e.course.code} sub={e.course.name} /> },
                ...GROUP_FIELDS.map(([type, field]) => ({
                  key: field,
                  header: TYPE_LABEL[type],
                  render: (e) => (e[field] ? `${TYPE_LABEL[type]} ${e[field].groupNumber} · ${sessionsText(e[field])}` : '—'),
                })),
              ]}
            />
          </div>
        )}
      </Modal>
    </>
  );
}
