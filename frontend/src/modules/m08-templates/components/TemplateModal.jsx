import { useEffect, useMemo, useRef, useState } from 'react';
import { Alert, Button, Checkbox, EmptyState, Icon, IconButton, KeyValue, Modal, Note, Select, Spinner, Tag, TextField, useToast } from '../../../components/ui';
import { errorMessage } from '../../../api/client';
import { createTemplate, fetchTemplateOptions } from '../api';
import { GROUP_FIELDS, TYPE_LABEL, clashReason, findClashes, sessionsText, studyGroupLabel } from '../schedule';
import WeekGrid from './WeekGrid';

// Normal students always have a declared major (UNDECLARED students are advising students)
const MAJOR_OPTIONS = ['CS', 'DMET'];
const SEMESTER_OPTIONS = Array.from({ length: 10 }, (_, i) => ({ value: String(i + 1), label: `Semester ${i + 1}` }));

/** Calendar sessions of one chosen group, tagged so the grid can highlight all sessions of the group together. */
const sessionsOf = (row, group, color) =>
  group.sessions.map((s) => ({ ...s, code: row.course.code, type: group.type, color, groupNumber: group.groupNumber, groupKey: `${row.offering}|${group._id}` }));

/**
 * A new course row starts with, for each part (lecture / tutorial / lab), the first group that does not clash
 * with what is already chosen (or the first group when every one clashes: the clash message then says so).
 */
function startingGroups(offering, takenSessions) {
  const row = { offering: offering._id, lectureGroup: null, tutorialGroup: null, labGroup: null };
  const taken = [...takenSessions];
  for (const [type, field] of GROUP_FIELDS) {
    const groups = offering.groups.filter((g) => g.type === type);
    if (groups.length === 0) continue;
    const pick = groups.find((g) => !clashReason(g, taken)) ?? groups[0];
    row[field] = pick._id;
    taken.push(...pick.sessions.map((s) => ({ ...s, code: offering.course.code, type })));
  }
  return row;
}

/**
 * Create a standard schedule template in a wide pop-up: the form on the left, the timetable on the right.
 * Groups are picked ON the timetable: the active course's other groups show as dashed blocks at their real
 * times (red when they would clash); clicking one chooses it.
 * defaults: { term, major, semester, groupNumber } pre-filled from what the page is showing.
 * onSaved(template) runs after a successful save.
 */
export default function TemplateModal({ open, onClose, onSaved, defaults }) {
  const toast = useToast();
  const [form, setForm] = useState(defaults);
  const [rows, setRows] = useState([]); // [{ offering, lectureGroup, tutorialGroup, labGroup }] (ids)
  const [activeId, setActiveId] = useState(null); // offering whose groups are shown on the timetable
  const [hoverKey, setHoverKey] = useState(null);
  const [terms, setTerms] = useState([]);
  const [offerings, setOfferings] = useState([]);
  const [loading, setLoading] = useState(false);
  const [loadError, setLoadError] = useState('');
  const [saveError, setSaveError] = useState('');
  const [saving, setSaving] = useState(false);
  const lastTerm = useRef(null);

  // Fresh form every time the pop-up opens
  useEffect(() => {
    if (!open) return;
    setForm({ ...defaults, isPublished: false });
    setRows([]);
    setActiveId(null);
    setSaveError('');
    lastTerm.current = defaults.term;
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [open]);

  // Offerings depend on the term; "recommended" depends on major + semester
  useEffect(() => {
    if (!open) return;
    let cancelled = false;
    setLoading(true);
    setLoadError('');
    fetchTemplateOptions({ term: form.term || undefined, major: form.major, semester: form.semester })
      .then((data) => {
        if (cancelled) return;
        setTerms(data.terms);
        setOfferings(data.offerings);
        if (!form.term) setForm((f) => ({ ...f, term: data.term._id }));
      })
      .catch((err) => !cancelled && setLoadError(errorMessage(err)))
      .finally(() => !cancelled && setLoading(false));
    return () => {
      cancelled = true;
    };
  }, [open, form.term, form.major, form.semester]);

  // Offerings belong to one term: switching term empties the course rows
  useEffect(() => {
    if (lastTerm.current && form.term && lastTerm.current !== form.term) {
      setRows([]);
      setActiveId(null);
    }
    lastTerm.current = form.term;
  }, [form.term]);

  const set = (key) => (value) => setForm((f) => ({ ...f, [key]: value }));

  const offeringById = useMemo(() => new Map(offerings.map((o) => [o._id, o])), [offerings]);

  // Rows with full course + group objects (+ a colour per course), for labels, the grid and the clash check
  const fullRows = useMemo(
    () =>
      rows
        .map((r, i) => {
          const o = offeringById.get(r.offering);
          if (!o) return null;
          const group = (id) => o.groups.find((g) => g._id === id) ?? null;
          return { ...r, color: i % 5, offeringDoc: o, course: o.course, lectureGroup: group(r.lectureGroup), tutorialGroup: group(r.tutorialGroup), labGroup: group(r.labGroup) };
        })
        .filter(Boolean),
    [rows, offeringById]
  );

  // Every chosen class, per (course, part), so a candidate can be checked against everything except the group it would replace
  const chosen = useMemo(
    () => fullRows.flatMap((r) => GROUP_FIELDS.flatMap(([, field]) => (r[field] ? [{ offering: r.offering, field, sessions: sessionsOf(r, r[field], r.color) }] : []))),
    [fullRows]
  );
  const chosenSessions = useMemo(() => chosen.flatMap((c) => c.sessions), [chosen]);
  const clashes = useMemo(() => findClashes(chosenSessions), [chosenSessions]);

  // The active course's other groups: dashed "option" blocks, or red "blocked" ones when they would clash
  const gridSessions = useMemo(() => {
    const active = fullRows.find((r) => r.offering === activeId);
    if (!active) return chosenSessions;
    const options = GROUP_FIELDS.flatMap(([type, field]) => {
      const others = chosen.filter((c) => !(c.offering === active.offering && c.field === field)).flatMap((c) => c.sessions);
      return active.offeringDoc.groups
        .filter((g) => g.type === type && g._id !== active[field]?._id)
        .flatMap((g) => {
          const reason = clashReason(g, others);
          return sessionsOf(active, g, active.color).map((s) => ({
            ...s,
            variant: reason ? 'blocked' : 'option',
            reason,
            onPick: () => setGroup(active.offering, field, g._id),
          }));
        });
    });
    return [...chosenSessions, ...options];
  }, [fullRows, chosen, chosenSessions, activeId]);

  const addOptions = offerings
    .filter((o) => !rows.some((r) => r.offering === o._id))
    .map((o) => ({ value: o._id, label: `${o.course.code} · ${o.course.name}${o.eligible ? ' · Recommended' : ''}` }));

  const addCourse = (offeringId) => {
    const o = offeringById.get(offeringId);
    if (!o) return;
    setRows((rs) => [...rs, startingGroups(o, chosenSessions)]);
    setActiveId(o._id);
  };
  function setGroup(offeringId, field, groupId) {
    setHoverKey(null);
    setRows((rs) => rs.map((r) => (r.offering === offeringId ? { ...r, [field]: groupId } : r)));
  }
  const removeCourse = (offeringId) => {
    setRows((rs) => rs.filter((r) => r.offering !== offeringId));
    if (activeId === offeringId) setActiveId(null);
  };

  const groupNumber = Number(form.groupNumber);
  const groupNumberError = form.groupNumber !== '' && (!Number.isInteger(groupNumber) || groupNumber < 1) ? 'Use a whole number of 1 or more' : '';
  const canSave = form.term && form.major && form.semester && Number.isInteger(groupNumber) && groupNumber >= 1 && rows.length > 0 && clashes.length === 0;
  const creditHours = fullRows.reduce((sum, r) => sum + (r.course.creditHours ?? 0), 0);
  const activeRow = fullRows.find((r) => r.offering === activeId);

  // A save error is about the data that was sent: once anything changes, it no longer applies
  useEffect(() => setSaveError(''), [form, rows]);

  const messages = [
    saveError && { title: 'Could not create the template', text: saveError },
    loadError && { title: 'Could not load the offerings', text: loadError },
    clashes.length > 0 && { title: 'Timetable clash', text: `${clashes.join('; ')}. Pick other groups so no two classes meet at the same time.` },
  ].filter(Boolean);

  const save = async () => {
    setSaving(true);
    setSaveError('');
    try {
      const template = await createTemplate({
        term: form.term,
        major: form.major,
        semester: Number(form.semester),
        groupNumber,
        isPublished: form.isPublished,
        entries: rows.map(({ offering, lectureGroup, tutorialGroup, labGroup }) => ({ offering, lectureGroup, tutorialGroup, labGroup })),
      });
      toast(`Template ${template.studyGroup} created`);
      onSaved(template);
    } catch (err) {
      setSaveError(errorMessage(err));
    } finally {
      setSaving(false);
    }
  };

  return (
    <Modal
      open={open}
      onClose={onClose}
      icon="grid"
      title="New schedule template"
      description="The standard weekly schedule of one study group of normal students."
      width={1200}
      footer={
        <>
          <Button variant="ghost" onClick={onClose}>
            Cancel
          </Button>
          <Button variant="primary" icon="check" onClick={save} loading={saving} disabled={!canSave}>
            Create template
          </Button>
        </>
      }
    >
      {/* Only scrolls on short screens: the pop-up never grows past the window */}
      <div style={{ maxHeight: `calc(100vh - ${messages.length ? 300 : 210}px)`, overflowY: 'auto', scrollbarWidth: 'thin', margin: '0 -4px', padding: '0 4px' }}>
        <div className="ot-grid ot-grid--2" style={{ gap: 'var(--space-6)', alignItems: 'start' }}>
          {/* ---- Left: who the template is for + its courses ---- */}
          <div className="ot-col" style={{ gap: 'var(--space-4)' }}>
            <div className="ot-grid ot-grid--2">
              <Select
                label="Term"
                options={terms.map((t) => ({ value: t._id, label: t.isCurrent ? `${t.name} (current)` : t.name }))}
                value={form.term}
                onChange={set('term')}
              />
              <Select label="Major" options={MAJOR_OPTIONS} value={form.major} onChange={set('major')} />
              <Select label="Semester" options={SEMESTER_OPTIONS} value={form.semester} onChange={set('semester')} />
              <TextField
                label="Group number"
                type="number"
                min={1}
                value={form.groupNumber}
                onChange={(e) => set('groupNumber')(e.target.value)}
                error={groupNumberError}
              />
            </div>

            <Checkbox
              label="Publish now (students can only be assigned to a published template)"
              checked={Boolean(form.isPublished)}
              onChange={(e) => set('isPublished')(e.target.checked)}
            />

            <div className="ot-col">
              <div className="ot-row" style={{ justifyContent: 'space-between' }}>
                <strong>Courses</strong>
                {loading && <Spinner />}
              </div>
              <Select
                label="Add a course"
                placeholder={addOptions.length ? 'Choose a published offering…' : 'No more published offerings in this term'}
                options={addOptions}
                value=""
                onChange={addCourse}
                disabled={addOptions.length === 0}
              />

              {fullRows.length === 0 && !loading && (
                <EmptyState icon="book" title="No courses yet" description="Add the courses this group takes, then pick their groups on the timetable." />
              )}

              {fullRows.map((r) => {
                const active = r.offering === activeId;
                return (
                  <div
                    key={r.offering}
                    role="button"
                    tabIndex={0}
                    aria-pressed={active}
                    onClick={() => setActiveId(r.offering)}
                    onKeyDown={(e) => (e.key === 'Enter' || e.key === ' ') && e.target === e.currentTarget && (e.preventDefault(), setActiveId(r.offering))}
                    className="ot-col"
                    style={{
                      border: `${active ? 2 : 1}px solid ${active ? 'var(--primary)' : 'var(--border)'}`,
                      background: active ? 'var(--surface-alt)' : 'var(--surface)',
                      borderRadius: 'var(--radius-list)',
                      padding: active ? 'calc(var(--space-3) - 1px)' : 'var(--space-3)',
                      gap: 'var(--space-2)',
                      cursor: 'pointer',
                    }}
                  >
                    <div className="ot-row" style={{ justifyContent: 'space-between', flexWrap: 'nowrap' }}>
                      <div className="ot-row" style={{ gap: 'var(--space-2)' }}>
                        <span className="ot-legend__swatch" style={{ background: `var(--course-${r.color + 1}-bg)` }} />
                        <strong>{r.course.code}</strong>
                        <span className="ot-muted">{r.course.name}</span>
                        <Tag>{r.course.creditHours} credit hours</Tag>
                      </div>
                      <IconButton
                        icon="trash"
                        tone="danger"
                        label={`Remove ${r.course.code}`}
                        onClick={(e) => {
                          e.stopPropagation();
                          removeCourse(r.offering);
                        }}
                      />
                    </div>

                    {GROUP_FIELDS.map(([type, field]) =>
                      r[field] ? (
                        <div key={field} className="ot-row" style={{ gap: 'var(--space-3)', flexWrap: 'nowrap', fontSize: 13 }}>
                          <span className="ot-muted" style={{ width: 64, flexShrink: 0, fontWeight: 600 }}>
                            {TYPE_LABEL[type]}
                          </span>
                          <span>
                            <strong>Group {r[field].groupNumber}</strong>
                            <span className="ot-muted"> · {sessionsText(r[field])} · {r[field].remainingCapacity} seats left</span>
                          </span>
                        </div>
                      ) : null
                    )}

                    <span className="ot-row" style={{ gap: 6, fontSize: 12, color: active ? 'var(--primary)' : 'var(--muted)', fontWeight: 600 }}>
                      <Icon name={active ? 'arrowRight' : 'pencil'} size={13} />
                      {active ? 'Pick its groups on the timetable' : 'Click to change its groups'}
                    </span>
                  </div>
                );
              })}
              <Note>Only published offerings of the chosen term can be used. Recommended ones match the major and semester.</Note>
            </div>
          </div>

          {/* ---- Right: the timetable, where groups are picked ---- */}
          <div className="ot-col" style={{ gap: 'var(--space-3)', position: 'sticky', top: 0 }}>
            <div className="ot-grid ot-grid--3">
              <KeyValue label="Study group" icon="users" value={studyGroupLabel({ ...form, groupNumber: groupNumberError ? '' : form.groupNumber })} />
              <KeyValue label="Courses" icon="book" value={fullRows.length} />
              <KeyValue label="Credit hours" icon="clock" value={creditHours} />
            </div>

            {activeRow ? (
              <div className="ot-legend" style={{ fontSize: 12 }}>
                <span className="ot-legend__item">
                  <span className="ot-legend__swatch" style={{ background: `var(--course-${activeRow.color + 1}-bg)` }} />
                  Chosen
                </span>
                <span className="ot-legend__item">
                  <span className="ot-legend__swatch" style={{ background: 'var(--surface)', border: `1.5px dashed var(--course-${activeRow.color + 1}-fg)` }} />
                  Other {activeRow.course.code} groups: click one to choose it
                </span>
                <span className="ot-legend__item">
                  <span className="ot-legend__swatch" style={{ background: 'var(--danger-bg)', border: '1.5px dashed var(--danger)' }} />
                  Would clash
                </span>
              </div>
            ) : (
              fullRows.length > 0 && <span className="ot-muted" style={{ fontSize: 12 }}>Click a course on the left to see its other groups here.</span>
            )}

            <WeekGrid sessions={gridSessions} compact hoverKey={hoverKey} onHover={setHoverKey} />
          </div>
        </div>
      </div>

      {/* Messages sit OUTSIDE the scrolling area, right above the buttons, so they are seen wherever you scrolled */}
      {messages.length > 0 && (
        <div className="ot-col" style={{ gap: 'var(--space-2)' }}>
          {messages.map((m) => (
            <Alert key={m.title} tone="danger" title={m.title}>
              {m.text}
            </Alert>
          ))}
        </div>
      )}
    </Modal>
  );
}
