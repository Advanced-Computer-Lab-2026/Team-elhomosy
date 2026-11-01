import { useEffect, useRef, useState } from 'react';
import {
  Card,
  Icon,
  IconButton,
  Switch,
  KeyValue,
  StatusBadge,
  SegmentedControl,
  DataTable,
  Tag,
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
import AddGroupsDrawer from './AddGroupsDrawer';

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
const TYPE_SHORT = { lecture: 'LEC', tutorial: 'TUT', lab: 'LAB' };
const TYPE_TABS = [
  { value: 'all', label: 'All' },
  { value: 'lecture', label: 'Lectures' },
  { value: 'tutorial', label: 'Tutorials' },
  { value: 'lab', label: 'Labs' },
];

/** "08:15" to "09:45" becomes "Slot 1" (hover shows the times). Other times are shown as a range. */
function SlotCell({ startTime, endTime }) {
  const slot = GUC_SLOTS.find((s) => s.start === startTime && s.end === endTime);
  const range = `${startTime} – ${endTime}`;
  return <span title={range}>{slot ? `Slot ${slot.slot}` : range}</span>;
}

/** Wireframe group codes: lecture "1", tutorial "T05", lab "L05". */
const groupCode = (g) => (g.type === 'lecture' ? String(g.groupNumber) : `${g.type === 'tutorial' ? 'T' : 'L'}${String(g.groupNumber).padStart(2, '0')}`);

/** The capacity bar from the design system: teal while there is room, red when full. */
function CapacityBar({ assigned, max }) {
  const percent = max > 0 ? Math.min(100, Math.round((assigned / max) * 100)) : 0;
  return (
    <div className={`ot-cap${assigned >= max ? ' ot-cap--full' : ''}`}>
      <span className="ot-cap__track">
        <span className="ot-cap__fill" style={{ width: `${percent}%` }} />
      </span>
      <span className="ot-cap__text">
        {assigned}/{max}
      </span>
    </div>
  );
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
  const [addOpen, setAddOpen] = useState(false); // the "add several groups" drawer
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
    if (g.assignedCount > 0) dialog = { title: `${groupName(g)} can't be deleted`, text: `${students(g.assignedCount)} assigned to it. Move or remove them first.`, blocked: true };
    else if (g.usedBy?.length > 0)
      dialog = { title: `${groupName(g)} can't be deleted`, text: `It is used by the schedule template${g.usedBy.length === 1 ? '' : 's'} ${g.usedBy.join(', ')}. Remove it from ${g.usedBy.length === 1 ? 'that template' : 'those templates'} first.`, blocked: true };
    else dialog = { title: `Delete ${groupName(g).toLowerCase()}?`, text: `${course.code} ${groupName(g).toLowerCase()} and its sessions will be removed. This can't be undone.` };
  } else if (confirm?.kind === 'offering') {
    const templates = offering.usedByTemplates ?? [];
    if (offeringStudents > 0) dialog = { title: `${course.code} can't be deleted`, text: `${students(offeringStudents)} assigned to its groups. Move or remove them first.`, blocked: true };
    else if (templates.length > 0)
      dialog = { title: `${course.code} can't be deleted`, text: `It is used by the schedule template${templates.length === 1 ? '' : 's'} ${templates.join(', ')}. Remove it from ${templates.length === 1 ? 'that template' : 'those templates'} first.`, blocked: true };
    else dialog = { title: `Delete the ${course.code} offering?`, text: `All its groups will be removed from ${term.name}. The course stays in the catalogue. This can't be undone.` };
  }

  return (
    <Card>
      <div className="ot-col">
        {/* header: code + status on the left, Published switch + edit + delete on the right (wireframe) */}
        <div className="ot-row" style={{ justifyContent: 'space-between', alignItems: 'flex-start', flexWrap: 'wrap' }}>
          <div className="ot-col" style={{ gap: 4 }}>
            <div className="ot-row">
              <h2 className="ot-mono" style={{ margin: 0 }}>
                {course.code}
              </h2>
              <StatusBadge status={offering.isPublished ? 'Published' : 'Draft'} />
            </div>
            <span className="ot-muted">
              {course.name} · {term.name}
            </span>
          </div>
          <div className="ot-row">
            <Switch label="Published" checked={offering.isPublished} onChange={togglePublished} disabled={busy} />
            <IconButton icon="pencil" label="Edit details" onClick={() => setEditOpen(true)} />
            <IconButton icon="trash" tone="danger" label="Delete offering" onClick={() => setConfirm({ kind: 'offering' })} />
          </div>
        </div>

        {actionError && <Alert tone="danger">{actionError}</Alert>}

        {offering.conflictCount > 0 && (
          // e.g. after copying from another term: tell the admin exactly what to fix before publishing
          <Alert tone="warning" title={`${offering.conflictCount === 1 ? '1 group clashes' : `${offering.conflictCount} groups clash`} with other classes in ${term.name}`}>
            <ul style={{ margin: 0, paddingLeft: 18 }}>
              {offering.groups
                .filter((g) => g.conflicts?.length)
                .flatMap((g) => g.conflicts.map((m, i) => <li key={`${g._id}-${i}`}>{`${groupName(g)}: ${m}`}</li>))}
            </ul>
            Fix them with the pencil on each group before publishing.
          </Alert>
        )}

        <div className="ot-grid ot-grid--4" style={{ background: 'var(--surface-alt)', borderRadius: 'var(--radius-list)', padding: 'var(--space-4)' }}>
          <KeyValue icon="calendar" label="Year / term" value={`${term.academicYear} · ${term.season}`} />
          <KeyValue icon="user" label="Instructors" value={offering.instructors.join(', ') || null} />
          <KeyValue icon="users" label="Eligible groups" value={eligibleText(offering.eligibleGroups)} />
          <KeyValue icon="layers" label="Capacity" value={`${seats.assigned} / ${seats.total} seats`} />
        </div>

        <div className="ot-row" style={{ justifyContent: 'space-between', flexWrap: 'wrap' }}>
          <div className="ot-row">
            <strong>Groups</strong>
            <SegmentedControl label="Group type" options={TYPE_TABS} value={typeFilter} onChange={setTypeFilter} />
          </div>
          <Button size="sm" icon="plus" onClick={() => setAddOpen(true)}>
            Add groups
          </Button>
        </div>

        <DataTable
          caption="Groups of this offering"
          rows={rows}
          columns={[
            { key: 'type', header: 'Type', render: (g) => <Tag>{TYPE_SHORT[g.type]}</Tag> },
            {
              key: 'groupNumber',
              header: 'Group',
              render: (g) => (
                <div>
                  <strong>{groupCode(g)}</strong>
                  {g.usedBy?.length > 0 && <div className="ot-muted" title="Schedule templates (Module 8) that use this group">In {g.usedBy.join(', ')}</div>}
                  {g.conflicts?.length > 0 && (
                    <div style={{ color: 'var(--danger)' }} title={g.conflicts.join('\n')}>
                      ⚠ Clash
                    </div>
                  )}
                </div>
              ),
            },
            { key: 'day', header: 'Day', render: (g) => perSession(g, (s) => <span title={s.day}>{s.day.slice(0, 3)}</span>) },
            { key: 'slot', header: 'Slot', render: (g) => perSession(g, (s) => <SlotCell {...s} />) },
            {
              key: 'room',
              header: 'Room',
              render: (g) =>
                perSession(g, (s) => (
                  <span className="ot-row" style={{ gap: 4 }}>
                    <Icon name="pin" size={14} />
                    {s.room}
                  </span>
                )),
            },
            { key: 'assigned', header: 'Assigned', render: (g) => <CapacityBar assigned={g.assignedCount} max={g.maxCapacity} /> },
            { key: 'left', header: 'Left', render: (g) => <strong>{g.remainingCapacity}</strong> },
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
                <Button icon="plus" onClick={() => setAddOpen(true)}>
                  Add group
                </Button>
              }
            />
          }
        />

        <Note>
          Remaining seats are calculated. Edits that clash or drop capacity below assigned are blocked; groups with students, or used by a schedule template, cannot be deleted.
        </Note>
      </div>

      <GroupFormDrawer
        open={groupForm.open}
        group={groupForm.group}
        offering={offering}
        onClose={() => setGroupForm({ open: false, group: null })}
        onSaved={applyUpdate}
      />
      <AddGroupsDrawer open={addOpen} offering={offering} onClose={() => setAddOpen(false)} onSaved={applyUpdate} />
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