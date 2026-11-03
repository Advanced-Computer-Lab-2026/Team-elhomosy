import { useEffect, useState } from 'react';
import { Modal, Button, Alert, Spinner, useToast } from '../../../components/ui';
import { errorMessage } from '../../../api/client';
import { DAYS, GUC_SLOTS } from '../../../constants/enums';
import { fetchCourseGroups, setCourseGroups } from '../api';
import { TYPE_LABEL, TYPE_SHORT, shortDay } from '../groupText';
import GroupWhen from './GroupWhen';

/**
 * MODULE 7, reqs 75-78: choose the lecture, tutorial and lab group of ONE course in an advising student's draft.
 * A wide pop-up: the options on the left (when, where, seats left; full and clashing groups explained and not
 * selectable), and the student's week on the right showing where the chosen groups land. Pointing at a group
 * previews it on the week, including where it would clash.
 * Saving assigns (76), changes (77) or removes (78) groups; the server takes and gives back the seats.
 * Reusable: Module 6's draft page can open it per course.
 *
 *   <ChooseGroupsModal open scheduleId={id} course={{ _id, code, name }} context="Data Base I · for Hamza Wael"
 *     otherSessions={[{ day, startTime, endTime, label }]} hasNext onSaved={(schedule, { goNext }) => ...} onClose={close} />
 *   otherSessions: the student's classes in OTHER courses (for the week preview); hasNext: show "Save and next course"
 */

const TYPES = [
  { type: 'lecture', field: 'lectureGroup' },
  { type: 'tutorial', field: 'tutorialGroup' },
  { type: 'lab', field: 'labGroup' },
];

const BADGE = {
  ok: { background: 'var(--success-bg)', color: 'var(--success)' },
  full: { background: 'var(--surface-alt)', color: 'var(--muted)' },
  clash: { background: 'var(--danger-bg)', color: 'var(--danger)' },
};
const badgeStyle = (kind) => ({ flex: 'none', padding: '4px 10px', borderRadius: 999, fontWeight: 600, fontSize: 12, ...BADGE[kind] });

/** The student's week (Saturday-Thursday x slots 1-5) with the classes placed in their cells. */
function WeekPreview({ items }) {
  const CELL = {
    other: { background: 'var(--border)', color: 'var(--text)' },
    chosen: { background: 'var(--primary)', color: 'var(--on-primary)', fontWeight: 600 },
    preview: { background: 'var(--surface)', color: 'var(--primary)', border: '2px dashed var(--primary)' },
    clash: { background: 'var(--surface)', color: 'var(--danger)', border: '2px dashed var(--danger)', fontWeight: 600 },
  };
  return (
    <div style={{ display: 'grid', gridTemplateColumns: `56px repeat(${DAYS.length}, minmax(0, 1fr))`, gap: 4 }}>
      <div />
      {DAYS.map((d) => (
        <div key={d} style={{ color: 'var(--muted)', fontSize: 12, fontWeight: 600, textAlign: 'center' }}>
          {shortDay(d)}
        </div>
      ))}
      {GUC_SLOTS.map((slot) => [
        <div key={`s${slot.slot}`} style={{ color: 'var(--muted)', fontSize: 11, paddingTop: 4 }}>{`Slot ${slot.slot}`}</div>,
        ...DAYS.map((day) => {
          const here = items.filter((it) => it.day === day && it.startTime === slot.start);
          return (
            <div key={`${day}${slot.slot}`} style={{ minHeight: 46, background: 'var(--surface-alt)', borderRadius: 6, display: 'flex', flexDirection: 'column', gap: 2 }}>
              {here.map((it, i) => (
                <div key={i} title={it.label} style={{ borderRadius: 6, padding: '3px 5px', fontSize: 11, lineHeight: 1.25, ...CELL[it.kind] }}>
                  {it.label}
                </div>
              ))}
            </div>
          );
        }),
      ])}
    </div>
  );
}

export default function ChooseGroupsModal({ open, onClose, scheduleId, course, context, otherSessions = [], hasNext = false, onSaved }) {
  const toast = useToast();
  const [data, setData] = useState(null);
  const [choice, setChoice] = useState({});
  const [hovered, setHovered] = useState(null);
  const [loading, setLoading] = useState(false);
  const [saving, setSaving] = useState(null); // 'save' | 'next'
  const [error, setError] = useState('');

  useEffect(() => {
    if (!open || !scheduleId || !course?._id) return undefined;
    let cancelled = false;
    setLoading(true);
    setError('');
    setData(null);
    setHovered(null);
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

  const editable = Boolean(data && data.scheduleStatus === 'draft' && data.offering.isPublished);
  const changes = data ? TYPES.filter(({ field }) => String(choice[field] ?? '') !== String(data.current[field] ?? '')) : [];
  const code = data?.course.code ?? course?.code ?? '';

  // the week preview: other courses (grey), this course as chosen (teal), and the group being pointed at
  const label = (g) => `${code} ${TYPE_SHORT[g.type]} ${g.groupNumber}`;
  const weekItems = [...otherSessions.map((s) => ({ ...s, kind: 'other' }))];
  if (data) {
    for (const { field } of TYPES) {
      const g = data.groups.find((x) => String(x._id) === String(choice[field]));
      if (g) weekItems.push(...g.sessions.map((s) => ({ ...s, label: label(g), kind: 'chosen' })));
    }
    const h = data.groups.find((x) => String(x._id) === String(hovered));
    if (h && !TYPES.some(({ field }) => String(choice[field]) === String(h._id))) {
      weekItems.push(...h.sessions.map((s) => ({ ...s, label: label(h), kind: h.clashes.length ? 'clash' : 'preview' })));
    }
  }

  const save = async (goNext) => {
    setSaving(goNext ? 'next' : 'save');
    setError('');
    try {
      let schedule = null;
      if (changes.length) {
        const body = Object.fromEntries(changes.map(({ field }) => [field, choice[field] ?? null])); // only what changed
        schedule = await setCourseGroups(scheduleId, course._id, body);
        toast(`${code} groups saved`);
      }
      onSaved?.(schedule, { goNext });
      if (!goNext) onClose?.();
    } catch (err) {
      setError(errorMessage(err)); // e.g. "CSEN 501 Tutorial 2 is full" if someone took the last seat meanwhile
    } finally {
      setSaving(null);
    }
  };

  return (
    <Modal open={open} onClose={onClose} title={`Choose groups · ${code}`} description={context ?? course?.name} width={1120}>
      {error && <Alert tone="danger">{error}</Alert>}
      {loading && <Spinner />}
      {data && data.scheduleStatus !== 'draft' && <Alert tone="info">This schedule is no longer a draft. Changes now go through the student’s slot-change requests.</Alert>}
      {data && !data.offering.isPublished && <Alert tone="warning">{`${code} is not published yet, so its groups can’t be assigned.`}</Alert>}

      {data && (
        <div className="ot-row" style={{ flexWrap: 'wrap', gap: 24, alignItems: 'flex-start' }}>
          <div className="ot-col" style={{ flex: '1 1 440px', minWidth: 0, gap: 18 }}>
            {TYPES.filter(({ type }) => data.groups.some((g) => g.type === type)).map(({ type, field }) => {
              const selected = choice[field];
              return (
                <section key={type} className="ot-col" style={{ gap: 8 }} aria-label={`${TYPE_LABEL[type]} groups`}>
                  <div className="ot-row" style={{ justifyContent: 'space-between' }}>
                    <strong>{TYPE_LABEL[type]}</strong>
                    {selected && editable && (
                      <Button size="sm" variant="ghost" icon="x" onClick={() => setChoice((c) => ({ ...c, [field]: null }))}>
                        {`Remove ${type}`}
                      </Button>
                    )}
                  </div>
                  {!selected && <span className="ot-muted">{`No ${type} chosen yet.`}</span>}
                  <div role="radiogroup" aria-label={`${TYPE_LABEL[type]} group`} className="ot-col" style={{ gap: 8 }}>
                    {data.groups
                      .filter((g) => g.type === type)
                      .map((g) => {
                        const isSelected = String(selected ?? '') === String(g._id);
                        const clash = !g.isCurrent && g.clashes.length > 0;
                        const blocked = !g.isCurrent && (g.full || clash);
                        const kind = clash ? 'clash' : g.full && !g.isCurrent ? 'full' : 'ok';
                        const badge = kind === 'clash' ? 'Clash' : kind === 'full' ? 'Full' : `${g.remainingCapacity} seats left`;
                        return (
                          <button
                            key={g._id}
                            type="button"
                            role="radio"
                            aria-checked={isSelected}
                            aria-disabled={!editable || blocked}
                            aria-label={`${TYPE_LABEL[type]} ${g.groupNumber}`}
                            onClick={() => editable && !blocked && setChoice((c) => ({ ...c, [field]: g._id }))}
                            onMouseEnter={() => setHovered(g._id)}
                            onMouseLeave={() => setHovered(null)}
                            onFocus={() => setHovered(g._id)}
                            onBlur={() => setHovered(null)}
                            style={{
                              textAlign: 'left',
                              font: 'inherit',
                              color: 'inherit',
                              background: isSelected ? 'var(--surface-alt)' : 'var(--surface)',
                              border: isSelected ? '2px solid var(--primary)' : '1px solid var(--border)',
                              borderRadius: 'var(--radius-list)',
                              padding: '12px 14px',
                              display: 'flex',
                              gap: 12,
                              alignItems: 'flex-start',
                              cursor: !editable || blocked ? 'not-allowed' : 'pointer',
                              opacity: blocked ? 0.7 : 1,
                            }}
                          >
                            <span
                              aria-hidden="true"
                              style={{ flex: 'none', width: 20, height: 20, borderRadius: 999, border: `2px solid ${isSelected ? 'var(--primary)' : 'var(--border-strong)'}`, display: 'flex', alignItems: 'center', justifyContent: 'center', marginTop: 1 }}
                            >
                              {isSelected && <span style={{ width: 10, height: 10, borderRadius: 999, background: 'var(--primary)' }} />}
                            </span>
                            <span className="ot-col" style={{ flex: 1, minWidth: 0, gap: 6 }}>
                              <span className="ot-row" style={{ justifyContent: 'space-between', gap: 10 }}>
                                <span>
                                  <strong>{`${TYPE_LABEL[type]} ${g.groupNumber}`}</strong>
                                  {g.isCurrent && <span className="ot-muted">{' · current'}</span>}
                                </span>
                                <span style={badgeStyle(kind)}>{badge}</span>
                              </span>
                              <GroupWhen sessions={g.sessions} />
                              {clash && <span style={{ color: 'var(--danger)', fontWeight: 500 }}>{g.clashes[0]}</span>}
                            </span>
                          </button>
                        );
                      })}
                  </div>
                </section>
              );
            })}
          </div>

          <aside aria-label="The student's week with this choice" className="ot-col" style={{ flex: '1 1 360px', minWidth: 0, gap: 10, padding: 16, border: '1px solid var(--border)', borderRadius: 'var(--radius-card)' }}>
            <div className="ot-col" style={{ gap: 2 }}>
              <strong>The week with this choice</strong>
              <span className="ot-muted">Draft, not final. Point at a group to see where it would go.</span>
            </div>
            <WeekPreview items={weekItems} />
            <div className="ot-row" style={{ gap: 14, flexWrap: 'wrap', fontSize: 12, color: 'var(--muted)' }}>
              <span className="ot-row" style={{ gap: 6 }}><span style={{ width: 12, height: 12, borderRadius: 3, background: 'var(--border)' }} />Other courses</span>
              <span className="ot-row" style={{ gap: 6 }}><span style={{ width: 12, height: 12, borderRadius: 3, background: 'var(--primary)' }} />{`${code}, as chosen`}</span>
              <span className="ot-row" style={{ gap: 6 }}><span style={{ width: 12, height: 12, borderRadius: 3, border: '2px dashed var(--danger)' }} />A clash</span>
            </div>
          </aside>
        </div>
      )}

      {/* the buttons stay visible while the options scroll */}
      <div className="ot-row" style={{ position: 'sticky', bottom: 0, background: 'var(--surface)', padding: '14px 0 4px', borderTop: '1px solid var(--border)', justifyContent: 'space-between', flexWrap: 'wrap', gap: 10 }}>
        <span className="ot-muted">Seats are only taken when you save.</span>
        <div className="ot-row" style={{ gap: 8 }}>
          <Button variant="ghost" onClick={onClose}>
            Cancel
          </Button>
          <Button variant={hasNext ? 'secondary' : 'primary'} icon="check" loading={saving === 'save'} disabled={!editable || changes.length === 0 || Boolean(saving)} onClick={() => save(false)}>
            Save
          </Button>
          {hasNext && (
            <Button variant="primary" loading={saving === 'next'} disabled={!editable || Boolean(saving)} onClick={() => save(true)}>
              Save and next course
            </Button>
          )}
        </div>
      </div>
    </Modal>
  );
}