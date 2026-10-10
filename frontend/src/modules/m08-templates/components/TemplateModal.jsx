import { useEffect, useLayoutEffect, useMemo, useRef, useState } from 'react';
import {
  Alert, Button, Checkbox, ConfirmDialog, EmptyState, Icon, IconButton, KeyValue, Modal, Select, Spinner, Tag, TextField, useToast,
} from '../../../components/ui';
import { errorMessage } from '../../../api/client';
import { createTemplate, fetchTemplateOptions, updateTemplate } from '../api';
import { GROUP_FIELDS, TYPE_LABEL, clashReason, findClashes, overlaps, sessionsText, studyGroupLabel } from '../schedule';
import WeekGrid from './WeekGrid';

// Normal students always have a declared major (UNDECLARED students are advising students)
const MAJOR_OPTIONS = ['CS', 'DMET'];
const SEMESTER_OPTIONS = Array.from({ length: 10 }, (_, i) => ({ value: String(i + 1), label: `Semester ${i + 1}` }));

const students = (n) => `${n} student${n === 1 ? '' : 's'}`;
const groupLabel = (g) => `${TYPE_LABEL[g.type]} ${g.groupNumber}`;

/** Calendar sessions of one chosen group, tagged so the grid can highlight all sessions of the group together. */
const sessionsOf = (row, group, color) =>
  group.sessions.map((s) => ({ ...s, code: row.course.code, name: row.course.name, type: group.type, color, groupNumber: group.groupNumber, groupKey: `${row.offering}|${group._id}` }));

/**
 * A new course row starts with, for each part (lecture / tutorial / lab), the first FREE group that does not clash
 * with what is already chosen (or the first free one when all clash: the clash message says so). A group another
 * study group owns is never picked automatically: a part with no free group starts empty.
 */
function startingGroups(offering, takenSessions, usedHere) {
  const row = { offering: offering._id, lectureGroup: null, tutorialGroup: null, labGroup: null };
  const taken = [...takenSessions];
  for (const [type, field] of GROUP_FIELDS) {
    const free = offering.groups.filter((g) => g.type === type && !g.usedBy && !usedHere.has(g._id));
    if (free.length === 0) continue;
    const pick = free.find((g) => !clashReason(g, taken)) ?? free[0];
    row[field] = pick._id;
    taken.push(...pick.sessions.map((s) => ({ ...s, code: offering.course.code, type })));
  }
  return row;
}

/** Minutes since midnight, for "closest start time". */
const minutes = (t) => Number(t.slice(0, 2)) * 60 + Number(t.slice(3, 5));

/**
 * Free groups the owner of `taken` could move to, best first: enough seats for the owner's students (required), then
 * the same day as the taken group, then the closest start time, then the lowest group number.
 * They must not clash with the owner's other classes, and must not be used by this template.
 */
function replacementsFor(offering, taken, usedHere, freedId = null) {
  const first = taken.sessions[0];
  return offering.groups
    // freedId: the group this template has chosen for this part now; taking replaces it, so it becomes free
    .filter((g) => g.type === taken.type && g._id !== taken._id && !g.usedBy && (!usedHere.has(g._id) || g._id === freedId))
    .filter((g) => g.remainingCapacity >= (taken.ownerStudents ?? 0))
    .filter((g) => !g.sessions.some((s) => (taken.ownerBusy ?? []).some((b) => overlaps(s, b))))
    .sort(
      (a, b) =>
        Number(b.sessions.some((s) => s.day === first.day)) - Number(a.sessions.some((s) => s.day === first.day)) ||
        Math.abs(minutes(a.sessions[0].startTime) - minutes(first.startTime)) - Math.abs(minutes(b.sessions[0].startTime) - minutes(first.startTime)) ||
        a.groupNumber - b.groupNumber
    );
}

/** The ids of a saved template's entries, the shape the form works with. */
const rowsOf = (template) =>
  template.entries.map((e) => ({
    offering: e.offering,
    lectureGroup: e.lectureGroup?._id ?? null,
    tutorialGroup: e.tutorialGroup?._id ?? null,
    labGroup: e.labGroup?._id ?? null,
  }));

/**
 * Create (req 28) or edit (req 29) a standard schedule template in a wide pop-up: the form on the left, the
 * timetable on the right. Groups are picked ON the timetable for the course selected on the left:
 *  - dashed: a free group, click to choose it
 *  - purple: a tutorial/lab another study group owns that can be TAKEN; the owner always gets a replacement:
 *    this template's saved group of that course part (an exchange, when editing), or else a free group the system
 *    suggests and the coordinator can change
 *  - red: would clash, or cannot be taken; the tooltip says why
 * defaults: { term, major, semester, groupNumber } pre-filled from what the page is showing (create).
 * template: the template to edit (edit mode), with its studentCount. While students follow it, its major,
 *           semester and group number are locked and it cannot be unpublished; the term never changes.
 * onSaved(template) runs after a successful save.
 */
export default function TemplateModal({ open, onClose, onSaved, defaults, template = null }) {
  const editing = Boolean(template);
  const followers = template?.studentCount ?? 0;
  const locked = editing && followers > 0;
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
  // "offering|field" -> { owner, exchange, replacement } for groups taken from other study groups (pending until save)
  const [takes, setTakes] = useState({});
  const [pendingTake, setPendingTake] = useState(null); // the take waiting for confirmation
  const [notice, setNotice] = useState(null); // { title, text }: a short-lived note under "Add a course"

  // The note under "Add a course" goes away by itself after a few seconds
  useEffect(() => {
    if (!notice) return undefined;
    const timer = setTimeout(() => setNotice(null), 7000);
    return () => clearTimeout(timer);
  }, [notice]);
  const [saving, setSaving] = useState(false);
  const lastTerm = useRef(null);
  const scrollRef = useRef(null);
  const [scrollMax, setScrollMax] = useState(null);

  // The pop-up always fits the window: the scrolling middle gets exactly the height left after the title, the
  // messages and the buttons, re-measured when the window is resized or zoomed and when messages appear or change.
  useLayoutEffect(() => {
    if (!open) return undefined;
    const area = scrollRef.current;
    const box = area?.closest('.ot-modal');
    if (!area || !box) return undefined;
    const fit = () => {
      const chrome = box.offsetHeight - area.offsetHeight; // everything in the pop-up except the scrolling middle
      setScrollMax(Math.max(160, window.innerHeight - 40 - chrome)); // 40 = the overlay's padding above and below
    };
    fit();
    const watch = new ResizeObserver(fit);
    [...box.children].forEach((child) => child !== area && watch.observe(child));
    window.addEventListener('resize', fit);
    return () => {
      watch.disconnect();
      window.removeEventListener('resize', fit);
    };
  }, [open]);

  // Fresh form every time the pop-up opens: empty for create, the saved template for edit
  useEffect(() => {
    if (!open) return;
    if (template) {
      setForm({
        term: template.term._id,
        major: template.major,
        semester: String(template.semester),
        groupNumber: String(template.groupNumber),
        isPublished: template.isPublished,
      });
      setRows(rowsOf(template));
      lastTerm.current = template.term._id;
    } else {
      setForm({ ...defaults, isPublished: false });
      setRows([]);
      lastTerm.current = defaults.term;
    }
    setActiveId(null);
    setSaveError('');
    setTakes({});
    setPendingTake(null);
    setNotice(null);
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [open]);

  // Offerings depend on the term; "recommended" depends on major + semester.
  // When editing, the template's own groups must not count as "used by another template".
  useEffect(() => {
    if (!open) return;
    let cancelled = false;
    setLoading(true);
    setLoadError('');
    fetchTemplateOptions({ term: form.term || undefined, major: form.major, semester: form.semester, exclude: template?._id })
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
  }, [open, form.term, form.major, form.semester, template?._id]);

  // Offerings belong to one term: switching term empties the course rows
  useEffect(() => {
    if (lastTerm.current && form.term && lastTerm.current !== form.term) {
      setRows([]);
      setActiveId(null);
      setTakes({});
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

  // Tutorials/labs this template uses, and the free groups already promised to owners as replacements
  const usedHere = useMemo(() => {
    const ids = new Set(rows.flatMap((r) => [r.tutorialGroup, r.labGroup]).filter(Boolean));
    Object.values(takes).forEach((t) => t.replacement && !t.exchange && ids.add(t.replacement._id));
    return ids;
  }, [rows, takes]);

  // The group this template has SAVED for a course part: what an exchange gives the owner (edit only)
  const savedGroup = (offeringId, field) => template?.entries.find((e) => e.offering === offeringId)?.[field] ?? null;

  /**
   * Can this template take `g` (owned by another study group) for one part of a course?
   * -> { reason } when it cannot, else { exchange, replacement, alternatives } (what the owner gets instead).
   */
  const takeOption = (g, offeringId, field, ourOtherSessions) => {
    const offering = offeringById.get(offeringId);
    const clash = clashReason(g, ourOtherSessions);
    if (clash) return { reason: clash };
    const ownerStudents = g.ownerStudents ?? 0;
    // Our students join g while the owner's leave it
    if (followers - ownerStudents > g.remainingCapacity) return { reason: `Not enough seats in ${groupLabel(g)} for ${template?.studyGroup}'s ${students(followers)}` };

    const ours = savedGroup(offeringId, field);
    if (ours) {
      if (ours.sessions.some((s) => (g.ownerBusy ?? []).some((b) => overlaps(s, b)))) return { reason: `${g.usedBy} has a class at that time` };
      if (ownerStudents - followers > ours.remainingCapacity) return { reason: `Not enough seats for ${g.usedBy}'s ${students(ownerStudents)}` };
      return { exchange: true, replacement: ours, alternatives: [] };
    }
    const current = rows.find((r) => r.offering === offeringId)?.[field] ?? null;
    const alternatives = replacementsFor(offering, g, usedHere, current);
    if (alternatives.length === 0) {
      return { reason: `No free ${TYPE_LABEL[g.type].toLowerCase()} group fits ${g.usedBy}'s timetable and ${students(ownerStudents)}` };
    }
    return { exchange: false, replacement: alternatives[0], alternatives };
  };

  // The selected course's other groups on the timetable: dashed = free, purple = can be taken, red = cannot (why)
  const gridSessions = useMemo(() => {
    const active = fullRows.find((r) => r.offering === activeId);
    if (!active) return chosenSessions;
    const options = GROUP_FIELDS.flatMap(([type, field]) => {
      const others = chosen.filter((c) => !(c.offering === active.offering && c.field === field)).flatMap((c) => c.sessions);
      return active.offeringDoc.groups
        .filter((g) => g.type === type && g._id !== active[field]?._id && !(usedHere.has(g._id) && !g.usedBy))
        .flatMap((g) => {
          let variant;
          let reason;
          let onPick;
          if (!g.usedBy) {
            reason = clashReason(g, others);
            variant = reason ? 'blocked' : 'option';
            onPick = () => setGroup(active.offering, field, g._id);
          } else {
            const opt = takeOption(g, active.offering, field, others);
            reason = opt.reason;
            variant = reason ? 'blocked' : 'swap';
            onPick = () => setPendingTake({ offering: active.offering, field, group: g, owner: g.usedBy, code: active.course.code, ...opt });
          }
          return sessionsOf(active, g, active.color).map((s) => ({ ...s, variant, reason, owner: g.usedBy, onPick }));
        });
    });
    return [...chosenSessions, ...options];
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [fullRows, chosen, chosenSessions, activeId, usedHere, offeringById, template, followers]);

  /**
   * For a course not added yet: the parts with no free group, and whether each of them has a group that can be taken.
   * -> { blocked: [types with neither], owners: "7DMET1, 7DMET2" }
   */
  const addCheck = (o) => {
    const blocked = [];
    const owners = new Set();
    for (const [type, field] of GROUP_FIELDS) {
      const groups = o.groups.filter((g) => g.type === type);
      if (groups.length === 0 || groups.some((g) => !g.usedBy && !usedHere.has(g._id))) continue;
      groups.forEach((g) => g.usedBy && owners.add(g.usedBy));
      if (!groups.some((g) => g.usedBy && !takeOption(g, o._id, field, chosenSessions).reason)) blocked.push(type);
    }
    return { blocked, owners: [...owners].sort().join(', ') };
  };

  const addOptions = offerings
    .filter((o) => !rows.some((r) => r.offering === o._id))
    .map((o) => {
      const { blocked } = addCheck(o);
      const note = blocked.length ? ` · No free ${blocked.map((t) => TYPE_LABEL[t].toLowerCase()).join(' or ')} groups` : o.eligible ? ' · Recommended' : '';
      return { value: o._id, label: `${o.course.code} · ${o.course.name}${note}` };
    });

  // A course is added on free groups. If a part has no free group but one can be taken, that part starts empty and
  // the coordinator takes one on the timetable. If nothing can be taken for a part, the course is not added.
  const addCourse = (offeringId) => {
    const o = offeringById.get(offeringId);
    if (!o) return;
    const { blocked, owners } = addCheck(o);
    if (blocked.length > 0) {
      // A passing note right where the coordinator clicked, not a permanent message: nothing was added, so there is
      // nothing left to fix in the form
      const parts = blocked.map((t) => TYPE_LABEL[t].toLowerCase()).join(' and ');
      setNotice({
        title: `${o.course.code} can't be added`,
        text: `All its ${parts} groups belong to ${owners}. Ask an administrator to add one in Course Offerings.`,
      });
      return;
    }
    setNotice(null);
    setRows((rs) => [...rs, startingGroups(o, chosenSessions, usedHere)]);
    setActiveId(o._id);
  };

  // Choosing a group: a free one cancels any take planned for that part; a confirmed take records what the owner gets
  function setGroup(offeringId, field, groupId, take = null) {
    setHoverKey(null);
    setRows((rs) => rs.map((r) => (r.offering === offeringId ? { ...r, [field]: groupId } : r)));
    setTakes((tk) => {
      const next = { ...tk };
      if (take) next[`${offeringId}|${field}`] = take;
      else delete next[`${offeringId}|${field}`];
      return next;
    });
  }
  const confirmTake = () => {
    const p = pendingTake;
    setGroup(p.offering, p.field, p.group._id, { owner: p.owner, exchange: p.exchange, replacement: p.replacement });
    setPendingTake(null);
  };
  const removeCourse = (offeringId) => {
    setRows((rs) => rs.filter((r) => r.offering !== offeringId));
    setTakes((tk) => Object.fromEntries(Object.entries(tk).filter(([k]) => !k.startsWith(`${offeringId}|`))));
    if (activeId === offeringId) setActiveId(null);
  };

  const groupNumber = Number(form.groupNumber);
  const groupNumberError = form.groupNumber !== '' && (!Number.isInteger(groupNumber) || groupNumber < 1) ? 'Use a whole number of 1 or more' : '';
  // Chosen tutorials/labs that belong to another study group without a confirmed take
  const takenByOthers = fullRows.flatMap((r) =>
    ['tutorialGroup', 'labGroup']
      .filter((f) => r[f]?.usedBy && takes[`${r.offering}|${f}`]?.owner !== r[f].usedBy)
      .map((f) => `${r.course.code} ${groupLabel(r[f]).toLowerCase()} is used by ${r[f].usedBy}`)
  );
  // Parts of a course with no group chosen yet (all its groups were owned when it was added)
  const unchosen = fullRows.flatMap((r) =>
    GROUP_FIELDS.filter(([type, field]) => !r[field] && r.offeringDoc.groups.some((g) => g.type === type)).map(([type]) => `${r.course.code} ${TYPE_LABEL[type].toLowerCase()}`)
  );

  const canSave =
    form.term && form.major && form.semester && Number.isInteger(groupNumber) && groupNumber >= 1 && rows.length > 0 &&
    clashes.length === 0 && takenByOthers.length === 0 && unchosen.length === 0;
  const creditHours = fullRows.reduce((sum, r) => sum + (r.course.creditHours ?? 0), 0);
  const activeRow = fullRows.find((r) => r.offering === activeId);

  // A save error is about the data that was sent: once anything changes, it no longer applies
  useEffect(() => setSaveError(''), [form, rows]);

  const pendingText = Object.values(takes).map((t) =>
    t.exchange
      ? `${t.owner} gets this template's ${groupLabel(t.replacement)} in exchange.`
      : `${t.owner} moves to ${groupLabel(t.replacement)} (${sessionsText(t.replacement)}).`
  );
  const messages = [
    saveError && { tone: 'danger', title: editing ? 'Could not save the template' : 'Could not create the template', text: saveError },
    loadError && { tone: 'danger', title: 'Could not load the offerings', text: loadError },
    clashes.length > 0 && { tone: 'danger', title: 'Timetable clash', text: `${clashes.join('; ')}. Pick other groups so no two classes meet at the same time.` },
    takenByOthers.length > 0 && { tone: 'danger', title: 'Group already taken', text: `${takenByOthers.join('; ')}. Each study group needs its own tutorial and lab groups.` },
    unchosen.length > 0 && { tone: 'danger', title: 'Group not chosen yet', text: `Choose a group for ${unchosen.join(', ')}: click a purple block on the timetable to take one.` },
    pendingText.length > 0 && { tone: 'info', title: 'Changes to other study groups when you save', text: pendingText.join(' ') },
  ].filter(Boolean);

  const save = async () => {
    setSaving(true);
    setSaveError('');
    const body = {
      term: form.term,
      major: form.major,
      semester: Number(form.semester),
      groupNumber,
      isPublished: form.isPublished,
      entries: rows.map(({ offering, lectureGroup, tutorialGroup, labGroup }) => ({ offering, lectureGroup, tutorialGroup, labGroup })),
      takes: Object.entries(takes).map(([k, t]) => {
        const [offering, field] = k.split('|');
        return { offering, field, ...(!t.exchange && { replacement: t.replacement._id }) };
      }),
    };
    try {
      const saved = editing ? await updateTemplate(template._id, body) : await createTemplate(body);
      const moved = (saved.moves ?? []).map((m) => ` ${m.studyGroup} moved to ${TYPE_LABEL[m.type]} ${m.groupNumber}.`).join('');
      toast(`Template ${saved.studyGroup} ${editing ? 'saved' : 'created'}.${moved}`);
      onSaved(saved);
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
      icon={editing ? 'pencil' : 'grid'}
      title={editing ? `Edit template ${template.studyGroup}` : 'New schedule template'}
      description="The standard weekly schedule of one study group of normal students."
      width={1200}
      footer={
        <>
          <Button variant="ghost" onClick={onClose}>
            Cancel
          </Button>
          <Button variant="primary" icon="check" onClick={save} loading={saving} disabled={!canSave}>
            {editing ? 'Save changes' : 'Create template'}
          </Button>
        </>
      }
    >
      {/* Only scrolls on short screens: the pop-up never grows past the window */}
      <div
        ref={scrollRef}
        style={{ maxHeight: scrollMax ?? 'calc(100vh - 260px)', overflowY: 'auto', scrollbarWidth: 'thin', margin: '0 -4px', padding: '0 4px' }}
      >
        <div className="ot-grid ot-grid--2" style={{ gap: 'var(--space-6)', alignItems: 'start' }}>
          {/* ---- Left: who the template is for + its courses ---- */}
          <div className="ot-col" style={{ gap: 'var(--space-4)' }}>
            <div className="ot-grid ot-grid--2">
              <Select
                label="Term"
                options={terms.map((t) => ({ value: t._id, label: t.isCurrent ? `${t.name} (current)` : t.name }))}
                value={form.term}
                onChange={set('term')}
                disabled={editing}
              />
              <Select label="Major" options={MAJOR_OPTIONS} value={form.major} onChange={set('major')} disabled={locked} />
              <Select label="Semester" options={SEMESTER_OPTIONS} value={form.semester} onChange={set('semester')} disabled={locked} />
              <TextField
                label="Group number"
                type="number"
                min={1}
                value={form.groupNumber}
                onChange={(e) => set('groupNumber')(e.target.value)}
                error={groupNumberError}
                disabled={locked}
              />
            </div>

            <Checkbox
              label={`${editing ? 'Published' : 'Publish now'} (students can only be assigned to a published template)`}
              checked={Boolean(form.isPublished)}
              onChange={(e) => set('isPublished')(e.target.checked)}
              disabled={locked && template.isPublished}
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
              {notice && (
                <div
                  role="status"
                  className="ot-row"
                  style={{
                    gap: 'var(--space-2)',
                    flexWrap: 'nowrap',
                    alignItems: 'flex-start',
                    padding: 'var(--space-2) var(--space-3)',
                    borderRadius: 'var(--radius-control)',
                    border: '1px solid var(--border)',
                    background: 'var(--surface-alt)',
                    fontSize: 13,
                  }}
                >
                  <span style={{ color: 'var(--danger)', display: 'inline-flex', paddingTop: 2 }}>
                    <Icon name="info" size={15} />
                  </span>
                  <span style={{ flex: 1, minWidth: 0 }}>
                    <strong>{notice.title}.</strong> <span className="ot-muted">{notice.text}</span>
                  </span>
                  <IconButton icon="x" label="Dismiss" size={14} onClick={() => setNotice(null)} />
                </div>
              )}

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

                    {GROUP_FIELDS.map(([type, field]) => {
                      if (!r.offeringDoc.groups.some((g) => g.type === type)) return null;
                      return (
                        <div key={field} className="ot-row" style={{ gap: 'var(--space-3)', flexWrap: 'nowrap', fontSize: 13 }}>
                          <span className="ot-muted" style={{ width: 64, flexShrink: 0, fontWeight: 600 }}>
                            {TYPE_LABEL[type]}
                          </span>
                          {r[field] ? (
                            <span>
                              <strong>Group {r[field].groupNumber}</strong>
                              <span className="ot-muted"> · {sessionsText(r[field])} · {r[field].remainingCapacity} seats left</span>
                            </span>
                          ) : (
                            <span style={{ color: 'var(--danger)', fontWeight: 600 }}>Not chosen: take one on the timetable</span>
                          )}
                        </div>
                      );
                    })}

                    {GROUP_FIELDS.filter(([, field]) => takes[`${r.offering}|${field}`]).map(([type, field]) => {
                      const t = takes[`${r.offering}|${field}`];
                      return (
                        <span key={`take-${field}`} className="ot-row" style={{ gap: 6, fontSize: 12, fontWeight: 600, color: 'var(--purple)' }}>
                          <Icon name="swap" size={13} />
                          {TYPE_LABEL[type]} taken from {t.owner}:{' '}
                          {t.exchange ? `they get this course's saved ${TYPE_LABEL[type].toLowerCase()} in exchange` : `they move to ${groupLabel(t.replacement)}`} when you save
                        </span>
                      );
                    })}

                    {active &&
                      GROUP_FIELDS.filter(([type]) => type !== 'lecture').map(([type, field]) => {
                        const others = r.offeringDoc.groups.filter((g) => g.type === type && g.usedBy && g._id !== r[field]?._id);
                        if (others.length === 0) return null;
                        const ourOther = chosen.filter((c) => !(c.offering === r.offering && c.field === field)).flatMap((c) => c.sessions);
                        const takeable = others.filter((g) => !takeOption(g, r.offering, field, ourOther).reason);
                        const tail =
                          takeable.length > 0
                            ? `. You can take one from ${[...new Set(takeable.map((g) => g.usedBy))].join(', ')}: click a purple block on the timetable.`
                            : '. None can be taken right now: hover a red block on the timetable to see why.';
                        return (
                          <span key={field} className="ot-muted" style={{ fontSize: 12 }}>
                            {TYPE_LABEL[type]} {others.map((g) => g.groupNumber).join(', ')} belong{others.length === 1 ? 's' : ''} to other study groups
                            {tail}
                          </span>
                        );
                      })}

                    <span className="ot-row" style={{ gap: 6, fontSize: 12, color: active ? 'var(--primary)' : 'var(--muted)', fontWeight: 600 }}>
                      <Icon name={active ? 'arrowRight' : 'pencil'} size={13} />
                      {active ? 'Pick its groups on the timetable' : 'Click to change its groups'}
                    </span>
                  </div>
                );
              })}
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
                  Free {activeRow.course.code} groups: click one to choose it
                </span>
                <span className="ot-legend__item">
                  <span className="ot-legend__swatch" style={{ background: 'var(--surface)', border: '1.5px dashed var(--purple)' }} />
                  Another group&apos;s: click to take it
                </span>
                <span className="ot-legend__item">
                  <span className="ot-legend__swatch" style={{ background: 'var(--danger-bg)', border: '1.5px dashed var(--danger)' }} />
                  Not possible: hover to see why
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
      {/* Always rendered (hidden when empty) so the pop-up notices when messages appear and refits */}
      <div className="ot-col" style={{ gap: 'var(--space-2)' }} hidden={messages.length === 0}>
        {messages.map((m) => (
          <Alert key={m.title} tone={m.tone} title={m.title}>
            {m.text}
          </Alert>
        ))}
      </div>

      {/* Taking another study group's tutorial/lab: say exactly who gets what before it is planned */}
      <ConfirmDialog
        open={Boolean(pendingTake)}
        onClose={() => setPendingTake(null)}
        onConfirm={confirmTake}
        tone="info"
        title={pendingTake ? `Take ${pendingTake.code} ${groupLabel(pendingTake.group).toLowerCase()} from ${pendingTake.owner}?` : ''}
        confirmLabel="Take it"
      >
        {pendingTake && (
          <div className="ot-col" style={{ gap: 'var(--space-3)' }}>
            <span>
              {editing ? template.studyGroup : 'This template'} takes {groupLabel(pendingTake.group)} ({sessionsText(pendingTake.group)}) from{' '}
              {pendingTake.owner}.{' '}
              {pendingTake.exchange
                ? `${pendingTake.owner} gets ${template.studyGroup}'s ${groupLabel(pendingTake.replacement)} (${sessionsText(pendingTake.replacement)}) in exchange.`
                : `${pendingTake.owner}'s ${students(pendingTake.group.ownerStudents ?? 0)} move to ${groupLabel(pendingTake.replacement)} (${sessionsText(pendingTake.replacement)}).`}{' '}
              Nothing changes until you save, and both timetables are checked again then.
            </span>
            {!pendingTake.exchange && pendingTake.alternatives.length > 1 && (
              <Select
                label={`Change where ${pendingTake.owner} moves`}
                options={pendingTake.alternatives.map((g) => ({ value: g._id, label: `${groupLabel(g)} · ${sessionsText(g)} · ${g.remainingCapacity} seats left` }))}
                value={pendingTake.replacement._id}
                onChange={(id) => setPendingTake((p) => ({ ...p, replacement: p.alternatives.find((g) => g._id === id) }))}
              />
            )}
          </div>
        )}
      </ConfirmDialog>
    </Modal>
  );
}
