import { useEffect, useRef, useState } from 'react';
import { Icon, IconButton, StatusBadge, Tabs, Alert, EmptyState, Button, ConfirmDialog, TriageDetail, TriageMessage, useToast } from '../../../components/ui';
import { errorMessage } from '../../../api/client';
import { fetchOffering, deleteOffering, setPublished } from '../api';
import { sessionRows } from '../groupText';
import GroupFormModal from './GroupFormModal';
import EditOfferingModal from './EditOfferingModal';
import AddGroupsModal from './AddGroupsModal';
import SeatOutlook from './SeatOutlook';
import { checklistText } from '../seatOutlook';

/**
 * MODULE 7: the RIGHT side of the Course offerings page (inside TriageLayout). One offering and all its groups.
 *   req 23  view it            req 22  add groups            req 25  edit details or a group
 *   req 26  delete a group (inside the group form) or the offering                 req 27  publish / unpublish it
 *
 *   <OfferingDetail offeringId={id} onChanged={refreshList} onDeleted={(id) => …} openAddGroups={{ id, type }} />
 *   - onChanged:      something changed here, so the list on the left should reload
 *   - onDeleted(id):  the whole offering was deleted
 *   - openAddGroups:  { id, type } (optional): once THAT offering has loaded, open "Add groups" preset to `type`
 *                     (the Admin Home's "Add a group"); onAddGroupsOpened tells the page it happened
 */

const TYPES = ['lecture', 'tutorial', 'lab'];
const TYPE_LABEL = { lecture: 'Lecture', tutorial: 'Tutorial', lab: 'Lab' };
const PLURAL = { lecture: 'lectures', tutorial: 'tutorials', lab: 'labs' };
const TAB_LABEL = { lecture: 'Lectures', tutorial: 'Tutorials', lab: 'Labs' };
const groupName = (g) => `${TYPE_LABEL[g.type]} ${g.groupNumber}`;
const students = (n) => `${n} student${n === 1 ? ' is' : 's are'}`;
const seatsLeft = (g) => g.remainingCapacity ?? g.maxCapacity - (g.assignedCount ?? 0);
/** Students assigned = max capacity minus the seats left (the same value the seats number comes from, so they never disagree). */
const assignedOf = (g) => g.maxCapacity - seatsLeft(g);

/** [{CS,3},{DMET,3}] becomes "CS · DMET · semester 3" (one part per semester) */
function eligibleText(eligibleGroups = []) {
  const bySemester = new Map();
  for (const { major, semester } of eligibleGroups) bySemester.set(semester, [...(bySemester.get(semester) ?? []), major]);
  return [...bySemester].map(([semester, majors]) => `${majors.join(' · ')} · semester ${semester}`).join('; ') || null;
}

/** For a draft: what's done and what's missing, each missing item with the button that fixes it. */
function ReadyToPublish({ offering, onEditDetails, onAddGroups }) {
  const needed = TYPES.filter((t) => (offering.course?.[`${t}Hours`] ?? 0) > 0);
  const missing = needed.filter((t) => !offering.groups.some((g) => g.type === t));
  const items = [
    { ok: offering.instructors.length > 0, text: offering.instructors.length ? 'An instructor is set' : 'No instructor yet', fix: offering.instructors.length ? null : ['Edit details', onEditDetails] },
    {
      ok: offering.groups.length > 0 && missing.length === 0,
      text: offering.groups.length === 0 ? 'No groups yet' : missing.length ? `Missing ${missing.map((t) => PLURAL[t]).join(' and ')}, which the course has hours for` : 'It has the group types the course needs',
      fix: offering.groups.length === 0 || missing.length ? ['Add groups', () => onAddGroups(missing[0] ?? 'lecture')] : null,
    },
    { ok: !offering.conflictCount, text: offering.conflictCount ? 'Some groups clash (see above)' : 'No room or lecturer clashes' },
    // Demand Forecast: only when the seats look short or tight. A warning, never a block: the forecast is an estimate.
    ...(offering.outlook?.suggestion && (offering.outlook.status === 'short' || offering.outlook.status === 'tight')
      ? [
          {
            ok: false,
            text: checklistText(offering.outlook),
            hint: 'You can still publish: this is an estimate',
            fix: [
              `Add ${offering.outlook.suggestion.groups} ${TYPE_LABEL[offering.outlook.suggestion.type].toLowerCase()} group${offering.outlook.suggestion.groups === 1 ? '' : 's'}`,
              () => onAddGroups(offering.outlook.suggestion.type, offering.outlook.suggestion),
            ],
          },
        ]
      : []),
  ];
  if (items.every((i) => i.ok)) return null; // ready: the Publish button below says the rest
  return (
    <section aria-label="Before you publish" className="m07-ready">
      <strong className="m07-ready__title">Before you publish</strong>
      <ul className="m07-ready__list">
        {items.map((i) => (
          <li key={i.text} className={i.ok ? 'is-ok' : 'is-todo'}>
            <Icon name={i.ok ? 'check' : 'alert'} size={13} />
            <span className="m07-ready__text">
              {i.text}
              {i.hint && <small className="m07-ready__hint">{i.hint}</small>}
            </span>
            {i.fix && (
              <Button size="sm" variant="ghost" onClick={i.fix[1]}>
                {i.fix[0]}
              </Button>
            )}
          </li>
        ))}
      </ul>
    </section>
  );
}

/** One group: day tile · name + when/where/study groups · seats left · edit. */
function GroupRow({ group: g, onEdit }) {
  const rows = sessionRows(g.sessions);
  const first = rows[0];
  const left = seatsLeft(g);
  const full = left <= 0;
  const name = groupName(g);
  const studyGroups = (
    <>
      <span className="m07-fact" title={g.usedBy?.length ? 'Study groups whose schedule template uses this group' : undefined}>
        <Icon name="users" size={13} />
        {g.usedBy?.length ? g.usedBy.join(', ') : 'Any study group'}
      </span>
      {g.conflicts?.length > 0 && (
        <span className="m07-fact m07-fact--danger" title={g.conflicts.join('\n')}>
          <Icon name="alert" size={13} />
          Clash
        </span>
      )}
    </>
  );
  return (
    <li className="m07-group">
      <span className="m07-group__tile" aria-hidden="true">
        <span className="m07-group__day">{first ? first.days.split(' & ')[0].toUpperCase() : '—'}</span>
        <span className="m07-group__slot">{first?.slot ? `Slot ${first.slot}` : first?.time ?? ''}</span>
      </span>
      <span className="m07-group__main">
        <strong className="m07-group__name">{name}</strong>
        {rows.map((r, i) => (
          <span key={`${r.days}-${r.time}-${r.room}`} className="m07-group__facts">
            {rows.length > 1 || r.days.includes('&') ? (
              <span className="m07-fact">
                <Icon name="calendar" size={13} />
                {r.days}
              </span>
            ) : (
              <span className="ot-sr-only">{r.days}</span>
            )}
            <span className="m07-fact">
              <Icon name="clock" size={13} />
              {r.time}
            </span>
            <span className="m07-fact">
              <Icon name="pin" size={13} />
              Room {r.room}
            </span>
            {/* the study groups (and a clash) sit on the same line as the time and room (the last line if it meets more than once) */}
            {i === rows.length - 1 && studyGroups}
          </span>
        ))}
        {rows.length === 0 && <span className="m07-group__facts">{studyGroups}</span>}
      </span>
      <span className="m07-group__seats">
        {full ? (
          <>
            <strong className="m07-group__big m07-group__big--full">Full</strong>
            <span className="m07-group__cap">{`${assignedOf(g)} assigned · 0 seats left of ${g.maxCapacity}`}</span>
          </>
        ) : (
          <>
            <strong className="m07-group__big">{left}</strong>
            <span className="m07-group__cap">{`${assignedOf(g)} assigned · seats left of ${g.maxCapacity}`}</span>
          </>
        )}
      </span>
      <IconButton icon="pencil" label={`Edit ${name.toLowerCase()}`} onClick={() => onEdit(g)} />
    </li>
  );
}

export default function OfferingDetail({ offeringId, initial = null, onInitialUsed, onChanged, onDeleted, openAddGroups = null, onAddGroupsOpened }) {
  const toast = useToast();
  const seeded = initial && initial._id === offeringId ? initial : null; // fetched with the list: on screen from the first frame
  const [offering, setOffering] = useState(seeded);
  const [loading, setLoading] = useState(false);
  const [error, setError] = useState('');
  const [retryKey, setRetryKey] = useState(0);
  const [tab, setTab] = useState(() => (seeded ? TYPES.find((t) => seeded.groups.some((g) => g.type === t)) ?? 'lecture' : 'lecture'));

  const [groupForm, setGroupForm] = useState({ open: false, group: null });
  const [editOpen, setEditOpen] = useState(false);
  const [add, setAdd] = useState({ open: false, type: null, suggest: null }); // the "add groups" pop-up, its preset type and the forecast's suggestion
  const [confirm, setConfirm] = useState(null); // { kind: 'offering' }
  const [busy, setBusy] = useState(false);
  const [actionError, setActionError] = useState(''); // e.g. "cannot be unpublished: students already have it"

  // Load the offering whenever another one is opened. Only a NEW offering shows the spinner and picks its tab.
  const lastId = useRef(null);
  useEffect(() => {
    if (!offeringId) {
      setOffering(null);
      lastId.current = null;
      return undefined;
    }
    const isNew = lastId.current !== offeringId;
    lastId.current = offeringId;
    // the page already fetched this one together with its list: open it at once, no second request, no spinner
    if (isNew && initial && initial._id === offeringId) {
      setOffering(initial);
      setTab(TYPES.find((t) => initial.groups.some((g) => g.type === t)) ?? 'lecture');
      setLoading(false);
      setError('');
      onInitialUsed?.();
      return undefined;
    }
    let cancelled = false; // ignore an old answer that arrives after a newer request
    if (isNew) {
      setLoading(true);
      setActionError('');
    }
    setError('');
    fetchOffering(offeringId)
      .then((o) => {
        if (cancelled) return;
        setOffering(o);
        if (isNew) setTab(TYPES.find((t) => o.groups.some((g) => g.type === t)) ?? 'lecture'); // first tab with groups
      })
      .catch((err) => !cancelled && setError(errorMessage(err)))
      .finally(() => !cancelled && setLoading(false));
    return () => {
      cancelled = true;
    };
  }, [offeringId, retryKey]);

  // The Admin Home's "Add a group": open "Add groups" once that offering is here, preset to the full group's type.
  useEffect(() => {
    if (openAddGroups && offering?._id === openAddGroups.id) {
      const type = TYPES.includes(openAddGroups.type) ? openAddGroups.type : null;
      if (type) setTab(type);
      setAdd({ open: true, type });
      onAddGroupsOpened?.();
    }
  }, [openAddGroups, offering, onAddGroupsOpened]);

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
      toast(offering.isPublished ? `${offering.course.code} unpublished. It's no longer visible for scheduling.` : `${offering.course.code} published. It's now visible for scheduling.`);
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
      await deleteOffering(offering._id);
      toast(`${offering.course.code} offering deleted`);
      onDeleted?.(offering._id);
    } catch (err) {
      setActionError(errorMessage(err));
    } finally {
      setBusy(false);
      setConfirm(null);
    }
  };

  if (loading || (!offering && !error)) return <TriageMessage />;
  if (error) {
    return (
      <div className="ot-tri-detail">
        <div className="ot-tri-detail__scroll">
          <Alert tone="danger" title="Could not open this offering">
            {error}{' '}
            <Button size="sm" variant="secondary" onClick={() => setRetryKey((k) => k + 1)}>
              Try again
            </Button>
          </Alert>
        </div>
      </div>
    );
  }

  const { course, term, seats } = offering;
  const offeringStudents = seats?.assigned ?? 0;
  const totalLeft = offering.groups.reduce((n, g) => n + Math.max(0, seatsLeft(g)), 0);
  const totalAssigned = offering.groups.reduce((n, g) => n + assignedOf(g), 0); // the sum of the groups' own assigned numbers
  const groupsOf = (type) => offering.groups.filter((g) => g.type === type);
  const rows = groupsOf(tab);
  const tabs = TYPES.map((t) => {
    const list = groupsOf(t);
    const full = list.filter((g) => seatsLeft(g) <= 0).length;
    return {
      id: t,
      label: (
        <span className="m07-tab">
          {TAB_LABEL[t]}
          <span className="m07-tab__count">{list.length}</span>
          {full > 0 && <span className="m07-tab__full">{`${full} full`}</span>}
        </span>
      ),
    };
  });
  // suggest = the forecast's { type, groups, capacity }: "Add groups" opens with that many cards of that size already filled in
  const openAdd = (type, suggest = null) => {
    if (type) setTab(type);
    setAdd({ open: true, type, suggest });
  };

  // What the confirm dialog says. An offering with students or in a template can't be deleted, so we say so right away.
  let dialog = null;
  if (confirm?.kind === 'offering') {
    const templates = offering.usedByTemplates ?? [];
    if (offeringStudents > 0) dialog = { title: `${course.code} Can't Be Deleted`, text: `${students(offeringStudents)} assigned to its groups. Move or remove them first.`, blocked: true };
    else if (templates.length > 0)
      dialog = { title: `${course.code} Can't Be Deleted`, text: `It's used by the template${templates.length === 1 ? '' : 's'} ${templates.join(', ')}. Remove it from ${templates.length === 1 ? 'it' : 'them'} first.`, blocked: true };
    else dialog = { title: `Delete the ${course.code} Offering?`, text: "Its groups are deleted, but the course stays in the catalogue. This can't be undone." };
  }

  const noGroups = offering.groups.length === 0;

  return (
    <>
      <TriageDetail
        title={`${course.code} · ${course.name}`}
        status={<StatusBadge status={offering.isPublished ? 'Published' : 'Draft'} />}
        decision={
          <div className="m07-bar">
            <Button variant="ghost" icon="trash" className="m07-bar__delete" onClick={() => setConfirm({ kind: 'offering' })}>
              Delete offering
            </Button>
            <span className="m07-bar__right">
              <Button variant="secondary" icon="pencil" onClick={() => setEditOpen(true)}>
                Edit details
              </Button>
              {offering.isPublished ? (
                <Button variant="secondary" loading={busy} onClick={togglePublished}>
                  Unpublish
                </Button>
              ) : (
                <Button
                  variant="primary"
                  icon="check"
                  loading={busy}
                  disabled={noGroups}
                  title={noGroups ? 'Add at least one group before publishing' : undefined}
                  onClick={togglePublished}
                >
                  Publish
                </Button>
              )}
            </span>
          </div>
        }
      >
        <ul className="m07-facts" aria-label="About this offering">
          <li className="m07-fact">
            <Icon name="user" size={15} />
            <span className="ot-sr-only">Instructors: </span>
            {offering.instructors.join(', ') || 'No instructor yet'}
          </li>
          <li className="m07-fact">
            <Icon name="users" size={15} />
            <span className="ot-sr-only">Eligible groups: </span>
            {eligibleText(offering.eligibleGroups) ?? 'No eligible groups yet'}
          </li>
          <li className="m07-fact">
            <Icon name="grid" size={15} />
            <span>
              <strong className="m07-fact__strong">{totalLeft}</strong> of {seats.total} seats left · {totalAssigned} assigned
            </span>
          </li>
        </ul>

        {actionError && <Alert tone="danger">{actionError}</Alert>}

        {offering.conflictCount > 0 && (
          // e.g. after copying from another term: tell the admin exactly what to fix before publishing
          <Alert tone="warning" title={`${offering.conflictCount === 1 ? '1 group clashes' : `${offering.conflictCount} groups clash`} with other classes in ${term.name}`}>
            <ul className="m07-clashes">
              {offering.groups
                .filter((g) => g.conflicts?.length)
                .flatMap((g) =>
                  g.conflicts.map((m, i) => (
                    <li key={`${g._id}-${i}`}>
                      {`${groupName(g)}: ${m} `}
                      <Button size="sm" variant="ghost" onClick={() => setGroupForm({ open: true, group: g })}>
                        {`Fix ${groupName(g).toLowerCase()}`}
                      </Button>
                    </li>
                  ))
                )}
            </ul>
          </Alert>
        )}

        {/* Demand Forecast: seats against the students expected. Quiet when enough, a card with a one-click fix when short or tight. */}
        <SeatOutlook outlook={offering.outlook} onAdd={(suggestion) => openAdd(suggestion.type, suggestion)} />

        {!offering.isPublished && <ReadyToPublish offering={offering} onEditDetails={() => setEditOpen(true)} onAddGroups={openAdd} />}

        <div className="m07-tabbar">
          <Tabs tabs={tabs} value={tab} onChange={setTab} label="Group type" />
          <Button size="sm" variant="secondary" icon="plus" onClick={() => openAdd(tab)}>
            {`Add ${TYPE_LABEL[tab].toLowerCase()}`}
          </Button>
        </div>

        <div role="tabpanel" aria-label={TAB_LABEL[tab]}>
          {rows.length === 0 ? (
            <EmptyState
              icon="grid"
              title={`No ${PLURAL[tab]} yet`}
              description={`This offering has no ${TYPE_LABEL[tab].toLowerCase()} groups.`}
              action={
                <Button icon="plus" onClick={() => openAdd(tab)}>
                  {`Add ${TYPE_LABEL[tab].toLowerCase()}`}
                </Button>
              }
            />
          ) : (
            <ul className="m07-groups">
              {rows.map((g) => (
                <GroupRow key={g._id} group={g} onEdit={(group) => setGroupForm({ open: true, group })} />
              ))}
            </ul>
          )}
        </div>
      </TriageDetail>

      <GroupFormModal
        open={groupForm.open}
        group={groupForm.group}
        offering={offering}
        onClose={() => setGroupForm({ open: false, group: null })}
        onSaved={applyUpdate}
      />
      <AddGroupsModal
        open={add.open}
        offering={offering}
        type={add.type}
        suggest={add.suggest}
        onClose={() => setAdd({ open: false, type: null, suggest: null })}
        onSaved={applyUpdate}
      />
      <EditOfferingModal open={editOpen} offering={offering} onClose={() => setEditOpen(false)} onSaved={applyUpdate} />
      <ConfirmDialog
        open={Boolean(dialog)}
        title={dialog?.title}
        tone={dialog?.blocked ? 'info' : 'danger'}
        confirmLabel={dialog?.blocked ? 'OK' : 'Delete offering'}
        loading={busy}
        onClose={() => setConfirm(null)}
        onConfirm={dialog?.blocked ? () => setConfirm(null) : confirmDelete}
      >
        {dialog?.text}
      </ConfirmDialog>
    </>
  );
}
