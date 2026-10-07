import { useEffect, useRef, useState } from 'react';
import {
  Card,
  CardHeader,
  KeyValue,
  StatusBadge,
  SegmentedControl,
  DataTable,
  Tag,
  Badge,
  Note,
  Alert,
  Spinner,
  EmptyState,
  Button,
  RowActions,
  ConfirmDialog,
  useToast,
} from '../../../components/ui';
import { errorMessage } from '../../../api/client';
import { GUC_SLOTS } from '../../../constants/enums';
import { fetchOffering, deleteGroup, deleteOffering, setPublished } from '../api';
import GroupFormDrawer from './GroupFormDrawer';
import EditOfferingDrawer from './EditOfferingDrawer';

/**
 * MODULE 7: the RIGHT panel of the Course offerings page. One offering, its info and all its groups.
 *   req 23  view it            req 22  add a group           req 25  edit details or a group
 *   req 26  delete a group or the offering                   req 27  publish / unpublish it
 *
 *   <OfferingDetail offeringId={selectedId} refreshKey={detailKey} onChanged={refreshList} onDeleted={afterDelete} />
 *   - refreshKey: change it to reload (e.g. after the list published this offering)
 *   - onChanged:  something changed here, so the list on the left should reload
 *   - onDeleted:  the whole offering was deleted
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
const groupName = (g) => `${TYPE_LABEL[g.type]} ${g.groupNumber}`;
const students = (n) => `${n} student${n === 1 ? ' is' : 's are'}`;

export default function OfferingDetail({ offeringId, refreshKey = 0, onChanged, onDeleted }) {
  const toast = useToast();
  const [offering, setOffering] = useState(null);
  const [loading, setLoading] = useState(false);
  const [error, setError] = useState('');
  const [typeFilter, setTypeFilter] = useState('all');

  const [groupForm, setGroupForm] = useState({ open: false, group: null }); // group: null = add a new one
  const [editOpen, setEditOpen] = useState(false);
  const [confirm, setConfirm] = useState(null); // { kind: 'group', group } | { kind: 'offering' }
  const [busy, setBusy] = useState(false);
  const [actionError, setActionError] = useState(''); // e.g. "cannot be unpublished: students already have it"

  // Load the offering whenever another one is selected, or the page asks with refreshKey.
  // Only a NEW selection shows the spinner and resets the type tab.
  const lastId = useRef(null);
  useEffect(() => {
    if (!offeringId) {
      setOffering(null);
      lastId.current = null;
      return undefined;
    }
    const isNewSelection = lastId.current !== offeringId;
    lastId.current = offeringId;
    let cancelled = false; // ignore an old answer that arrives after a newer request
    if (isNewSelection) {
      setLoading(true);
      setTypeFilter('all');
      setActionError('');
    }
    setError('');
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
  }, [offeringId, refreshKey]);

  // A server answer with the whole updated offering: show it and tell the page.
  const applyUpdate = (updated) => {
    setOffering(updated);
    setActionError('');
    onChanged?.();
  };

  const togglePublished = async () => {
    setBusy(true);
    setActionError('');
    try {
      await setPublished([offering._id], !offering.isPublished);
      toast(`${offering.course.code} ${offering.isPublished ? 'unpublished' : 'published'}`);
      applyUpdate({ ...offering, isPublished: !offering.isPublished });
    } catch (err) {
      setActionError(errorMessage(err));
    } finally {
      setBusy(false);
    }
  };

  const confirmDelete = async () => {
    setBusy(true);
    setActionError('');
    try {
      if (confirm.kind === 'group') {
        const updated = await deleteGroup(offering._id, confirm.group._id);
        toast(`${groupName(confirm.group)} deleted`);
        applyUpdate(updated);
      } else {
        await deleteOffering(offering._id);
        toast(`${offering.course.code} offering deleted`);
        onDeleted?.();
      }
    } catch (err) {
      setActionError(errorMessage(err));
    } finally {
      setBusy(false);
      setConfirm(null);
    }
  };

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
  const offeringStudents = seats?.assigned ?? 0;

  // What the confirm dialog says. A group/offering with students can't be deleted, so we say so right away.
  let dialog = null;
  if (confirm?.kind === 'group') {
    const g = confirm.group;
    dialog =
      g.assignedCount > 0
        ? { title: `${groupName(g)} can't be deleted`, text: `${students(g.assignedCount)} assigned to it. Move or remove them first.`, blocked: true }
        : { title: `Delete ${groupName(g).toLowerCase()}?`, text: `${course.code} ${groupName(g).toLowerCase()} and its sessions will be removed. This can't be undone.` };
  } else if (confirm?.kind === 'offering') {
    dialog =
      offeringStudents > 0
        ? { title: `${course.code} can't be deleted`, text: `${students(offeringStudents)} assigned to its groups. Move or remove them first.`, blocked: true }
        : { title: `Delete the ${course.code} offering?`, text: `All its groups will be removed from ${term.name}. The course stays in the catalogue. This can't be undone.` };
  }

  return (
    <Card>
      <CardHeader
        title={course.code}
        icon="layers"
        action={
          <div className="ot-row">
            <StatusBadge status={offering.isPublished ? 'Published' : 'Draft'} />
            <Button size="sm" variant="ghost" icon="pencil" onClick={() => setEditOpen(true)}>
              Edit details
            </Button>
            <Button size="sm" variant="secondary" icon={offering.isPublished ? 'x' : 'check'} loading={busy && !confirm} onClick={togglePublished}>
              {offering.isPublished ? 'Unpublish' : 'Publish'}
            </Button>
            <Button size="sm" variant="ghost" icon="trash" onClick={() => setConfirm({ kind: 'offering' })}>
              Delete
            </Button>
          </div>
        }
      />
      <div className="ot-col">
        <div className="ot-muted">
          {course.name} · {term.name}
        </div>

        {actionError && <Alert tone="danger">{actionError}</Alert>}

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
                <RowActions
                  onEdit={() => setGroupForm({ open: true, group: g })}
                  onDelete={() => setConfirm({ kind: 'group', group: g })}
                  editLabel={`Edit ${groupName(g).toLowerCase()}`}
                  deleteLabel={`Delete ${groupName(g).toLowerCase()}`}
                />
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
        onSaved={applyUpdate}
      />
      <EditOfferingDrawer open={editOpen} offering={offering} onClose={() => setEditOpen(false)} onSaved={applyUpdate} />
      <ConfirmDialog
        open={Boolean(dialog)}
        title={dialog?.title}
        tone={dialog?.blocked ? 'info' : 'danger'}
        confirmLabel={dialog?.blocked ? 'OK' : 'Delete'}
        loading={busy}
        onClose={() => setConfirm(null)}
        onConfirm={dialog?.blocked ? () => setConfirm(null) : confirmDelete}
      >
        {dialog?.text}
      </ConfirmDialog>
    </Card>
  );
}