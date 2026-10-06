import { useEffect, useState } from 'react';
import { Card, CardHeader, KeyValue, StatusBadge, SegmentedControl, DataTable, Tag, Badge, Note, Alert, Spinner, EmptyState, Button, RowActions } from '../../../components/ui';
import { errorMessage } from '../../../api/client';
import { GUC_SLOTS } from '../../../constants/enums';
import { fetchOffering } from '../api';
import GroupFormDrawer from './GroupFormDrawer';

/**
 * MODULE 7, req 23: the RIGHT panel of the Course offerings page.
 * Shows one offering: its info and every lecture / tutorial / lab group with its sessions and seats.
 *
 *   <OfferingDetail offeringId={selectedId} onChanged={refreshList} />
 *
 * Groups can be added and edited here (req 22 / 25). `onChanged` tells the page that something changed,
 * so the list on the left can reload its group counts.
 */

const TYPE_LABEL = { lecture: 'Lecture', tutorial: 'Tutorial', lab: 'Lab' };
const TYPE_TABS = [
  { value: 'all', label: 'All' },
  { value: 'lecture', label: 'Lectures' },
  { value: 'tutorial', label: 'Tutorials' },
  { value: 'lab', label: 'Labs' },
];

/** "08:15" to "09:45" becomes "Slot 1 · 08:15 – 09:45" (the standard GUC slots). Other times are shown as they are. */
function timeLabel({ startTime, endTime }) {
  const slot = GUC_SLOTS.find((s) => s.start === startTime && s.end === endTime);
  const range = `${startTime} – ${endTime}`;
  return slot ? `Slot ${slot.slot} · ${range}` : range;
}

/** [{CS,3},{DMET,3}] becomes "CS, DMET · Sem 3" */
function eligibleText(eligibleGroups = []) {
  const bySemester = new Map();
  for (const { major, semester } of eligibleGroups) {
    bySemester.set(semester, [...(bySemester.get(semester) ?? []), major]);
  }
  return [...bySemester].map(([semester, majors]) => `${majors.join(', ')} · Sem ${semester}`).join(' ; ') || null;
}

/** A group can meet more than once a week, so each cell lists one line per session. */
const perSession = (group, render) => group.sessions.map((s, i) => <div key={i}>{render(s)}</div>);

export default function OfferingDetail({ offeringId, onChanged }) {
  const [offering, setOffering] = useState(null);
  const [loading, setLoading] = useState(false);
  const [error, setError] = useState('');
  const [typeFilter, setTypeFilter] = useState('all');
  const [groupForm, setGroupForm] = useState({ open: false, group: null }); // group: null = add a new one

  // Load the offering again whenever a different one is selected.
  useEffect(() => {
    if (!offeringId) {
      setOffering(null);
      return undefined;
    }
    let cancelled = false; // ignore an old answer that arrives after a newer request
    setLoading(true);
    setError('');
    setTypeFilter('all');
    fetchOffering(offeringId)
      .then((o) => {
        if (!cancelled) setOffering(o);
      })
      .catch((err) => {
        if (!cancelled) setError(errorMessage(err));
      })
      .finally(() => {
        if (!cancelled) setLoading(false);
      });
    return () => {
      cancelled = true;
    };
  }, [offeringId]);

  if (!offeringId) {
    return (
      <Card>
        <EmptyState icon="layers" title="Select an offering" description="Pick one from the list to see its groups, times and seats." />
      </Card>
    );
  }
  if (loading) {
    return (
      <Card>
        <Spinner />
      </Card>
    );
  }
  if (error) {
    return (
      <Card>
        <Alert tone="danger">{error}</Alert>
      </Card>
    );
  }
  if (!offering) return null;

  const { course, term, seats } = offering;
  const rows = typeFilter === 'all' ? offering.groups : offering.groups.filter((g) => g.type === typeFilter);

  return (
    <Card>
      <CardHeader title={course.code} icon="layers" action={<StatusBadge status={offering.isPublished ? 'Published' : 'Draft'} />} />
      <div className="ot-col">
        <div className="ot-muted">
          {course.name} · {term.name}
        </div>

        <div className="ot-grid ot-grid--4">
          <KeyValue label="Year / term" value={`${term.academicYear} · ${term.season}`} />
          <KeyValue label="Instructors" value={offering.instructors.join(', ') || null} />
          <KeyValue label="Eligible groups" value={eligibleText(offering.eligibleGroups)} />
          <KeyValue label="Capacity" value={`${seats.assigned} / ${seats.total} seats`} />
        </div>

        <CardHeader
          as="h4"
          title="Groups"
          icon="grid"
          action={
            <div className="ot-row">
              <SegmentedControl label="Group type" options={TYPE_TABS} value={typeFilter} onChange={setTypeFilter} />
              <Button size="sm" icon="plus" onClick={() => setGroupForm({ open: true, group: null })}>
                Add group
              </Button>
            </div>
          }
        />

        <DataTable
          caption="Groups of this offering"
          rows={rows}
          columns={[
            { key: 'type', header: 'Type', render: (g) => <Tag>{TYPE_LABEL[g.type]}</Tag> },
            { key: 'groupNumber', header: 'Group' },
            { key: 'day', header: 'Day', render: (g) => perSession(g, (s) => s.day) },
            { key: 'time', header: 'Time', render: (g) => perSession(g, timeLabel) },
            { key: 'room', header: 'Room', render: (g) => perSession(g, (s) => s.room) },
            { key: 'assigned', header: 'Assigned', render: (g) => `${g.assignedCount} / ${g.maxCapacity}` },
            {
              key: 'left',
              header: 'Left',
              render: (g) =>
                g.remainingCapacity === 0 ? (
                  <Badge tone="danger" dot={false}>
                    Full
                  </Badge>
                ) : (
                  g.remainingCapacity
                ),
            },
            {
              key: 'actions',
              header: '',
              render: (g) => (
                <RowActions onEdit={() => setGroupForm({ open: true, group: g })} editLabel={`Edit ${TYPE_LABEL[g.type].toLowerCase()} ${g.groupNumber}`} />
              ),
            },
          ]}
          empty={
            <EmptyState
              icon="grid"
              title="No groups"
              description={typeFilter === 'all' ? 'This offering has no groups yet.' : `This offering has no ${typeFilter} groups.`}
              action={
                <Button icon="plus" onClick={() => setGroupForm({ open: true, group: null })}>
                  Add group
                </Button>
              }
            />
          }
        />

        <Note>Remaining seats are calculated from the maximum capacity and the number of assigned students.</Note>
      </div>

      <GroupFormDrawer
        open={groupForm.open}
        group={groupForm.group}
        offering={offering}
        onClose={() => setGroupForm({ open: false, group: null })}
        onSaved={(updated) => {
          setOffering(updated); // the server answers with the whole updated offering
          onChanged?.();
        }}
      />
    </Card>
  );
}
