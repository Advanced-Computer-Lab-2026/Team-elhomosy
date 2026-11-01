import { useEffect, useState } from 'react';
import { Drawer, Button, Tag, Alert, Note, Spinner, useToast } from '../../../components/ui';
import { errorMessage } from '../../../api/client';
import { GUC_SLOTS } from '../../../constants/enums';
import { fetchCourseGroups, setCourseGroups } from '../api';

/**
 * MODULE 7, reqs 75-78: choose the lecture, tutorial and lab group of ONE course in an advising student's draft.
 * Shows every group with its time, room and seats left (req 75); full groups and groups that clash with the
 * student's other classes are shown but can't be picked, with the reason. Saving assigns (76), changes (77) or
 * removes (78) groups in one go; the server takes and gives back the seats.
 * Reusable: Module 6's draft page can open it for each course.
 *
 *   <ChooseGroupsDrawer open={open} scheduleId={id} course={{ _id, code, name }} onClose={close} onSaved={(schedule) => ...} />
 */

const TYPES = [
  { type: 'lecture', field: 'lectureGroup', label: 'Lecture' },
  { type: 'tutorial', field: 'tutorialGroup', label: 'Tutorial' },
  { type: 'lab', field: 'labGroup', label: 'Lab' },
];

/** "Saturday · Slot 1 (08:15–09:45) · H1" */
function sessionText(s) {
  const slot = GUC_SLOTS.find((x) => x.start === s.startTime && x.end === s.endTime);
  const time = slot ? `Slot ${slot.slot} (${s.startTime}–${s.endTime})` : `${s.startTime}–${s.endTime}`;
  return `${s.day} · ${time} · ${s.room}`;
}

export default function ChooseGroupsDrawer({ open, onClose, scheduleId, course, onSaved }) {
  const toast = useToast();
  const [data, setData] = useState(null);
  const [choice, setChoice] = useState({});
  const [loading, setLoading] = useState(false);
  const [saving, setSaving] = useState(false);
  const [error, setError] = useState('');

  useEffect(() => {
    if (!open || !scheduleId || !course?._id) return undefined;
    let cancelled = false;
    setLoading(true);
    setError('');
    setData(null);
    fetchCourseGroups(scheduleId, course._id)
      .then((res) => {
        if (cancelled) return;
        setData(res);
        setChoice({ lectureGroup: res.current.lectureGroup ?? null, tutorialGroup: res.current.tutorialGroup ?? null, labGroup: res.current.labGroup ?? null });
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
  }, [open, scheduleId, course?._id]);

  const editable = data && data.scheduleStatus === 'draft' && data.offering.isPublished;
  const changes = data ? TYPES.filter(({ field }) => String(choice[field] ?? '') !== String(data.current[field] ?? '')) : [];

  const save = async () => {
    setSaving(true);
    setError('');
    try {
      const body = Object.fromEntries(changes.map(({ field }) => [field, choice[field] ?? null])); // only what changed
      const schedule = await setCourseGroups(scheduleId, course._id, body);
      toast(`${course.code} groups saved`);
      onSaved?.(schedule);
      onClose?.();
    } catch (err) {
      setError(errorMessage(err)); // e.g. "CSEN 501 Tutorial 2 is full" if someone took the last seat meanwhile
    } finally {
      setSaving(false);
    }
  };

  return (
    <Drawer
      open={open}
      onClose={onClose}
      title={`Choose groups · ${course?.code ?? ''}`}
      description={course?.name}
      footer={
        <>
          <Button variant="ghost" onClick={onClose}>
            Cancel
          </Button>
          <Button variant="primary" icon="check" loading={saving} disabled={!editable || changes.length === 0} onClick={save}>
            Save groups
          </Button>
        </>
      }
    >
      {error && <Alert tone="danger">{error}</Alert>}
      {loading && <Spinner />}

      {data && data.scheduleStatus !== 'draft' && (
        <Alert tone="info">This schedule is no longer a draft. Changes now go through the student’s slot-change requests.</Alert>
      )}
      {data && !data.offering.isPublished && <Alert tone="warning">{`${data.course.code} is not published yet, so its groups can’t be assigned.`}</Alert>}

      {data &&
        TYPES.filter(({ type }) => data.groups.some((g) => g.type === type)).map(({ type, field, label }) => {
          const groups = data.groups.filter((g) => g.type === type);
          const selected = choice[field];
          return (
            <section key={type} className="ot-col" style={{ gap: 6 }} aria-label={`${label} groups`}>
              <div className="ot-row" style={{ justifyContent: 'space-between' }}>
                <strong>{label}</strong>
                {selected && editable && (
                  <Button size="sm" variant="ghost" icon="x" onClick={() => setChoice((c) => ({ ...c, [field]: null }))}>
                    {`Remove ${label.toLowerCase()}`}
                  </Button>
                )}
              </div>
              {!selected && <span className="ot-muted">{`No ${label.toLowerCase()} chosen yet.`}</span>}
              <div role="radiogroup" aria-label={`${label} group`} className="ot-col" style={{ gap: 6 }}>
                {groups.map((g) => {
                  const isSelected = String(selected ?? '') === String(g._id);
                  const blocked = !g.isCurrent && (g.full || g.clashes.length > 0);
                  return (
                    <button
                      key={g._id}
                      type="button"
                      role="radio"
                      aria-checked={isSelected}
                      aria-label={`${label} ${g.groupNumber}`}
                      disabled={!editable || blocked}
                      onClick={() => setChoice((c) => ({ ...c, [field]: g._id }))}
                      className={`ot-listitem ot-listitem--bordered${isSelected ? ' ot-listitem--selected' : ''}`}
                      style={{ textAlign: 'left', cursor: !editable || blocked ? 'not-allowed' : 'pointer', opacity: blocked ? 0.65 : 1, width: '100%', background: 'none', color: 'inherit' }}
                    >
                      <span className="ot-listitem__body">
                        <span className="ot-listitem__title">{`${label} ${g.groupNumber}`}</span>
                        {g.sessions.map((s, i) => (
                          <span key={i} className="ot-listitem__sub">
                            {sessionText(s)}
                          </span>
                        ))}
                        <span className="ot-listitem__sub">{`${g.remainingCapacity} of ${g.maxCapacity} seats left`}</span>
                        {!g.isCurrent &&
                          g.clashes.map((m, i) => (
                            <span key={i} className="ot-listitem__sub" style={{ color: 'var(--danger)' }}>
                              ⚠ {m}
                            </span>
                          ))}
                      </span>
                      {g.isCurrent ? <Tag>Current</Tag> : g.full ? <Tag>Full</Tag> : null}
                    </button>
                  );
                })}
              </div>
            </section>
          );
        })}

      {data && <Note>Full groups and groups that clash with the student’s other classes can’t be chosen. Seats are only taken when you save.</Note>}
    </Drawer>
  );
}