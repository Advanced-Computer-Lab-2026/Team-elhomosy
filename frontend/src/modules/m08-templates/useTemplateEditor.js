import { useEffect, useMemo, useRef, useState } from 'react';
import { errorMessage } from '../../api/client';
import { createTemplate, fetchTemplateOptions, fetchTemplates, updateTemplate } from './api';
import { GROUP_FIELDS, TYPE_LABEL, clashReason, findClashes, overlaps, sessionsText, studyGroupLabel } from './schedule';
import { clashWithText, groupLabel, replacementsFor, rowsOf, sessionsOf, startingGroups, students } from './templateEditor';

/**
 * MODULE 8 (reqs 28-29): the state and rules of the schedule template editor, moved out of the old TemplateModal
 * pop-up (same offerings lookup, clash checks, "take a group from another template", create / update / publish).
 *   template  the template to edit (with its studentCount), or null to create one
 *   defaults  { term, major, semester, groupNumber } for a new template (from the URL)
 * While students follow an edited template, its major, semester and group number are locked and it cannot go back
 * to draft; the term never changes.
 */
export default function useTemplateEditor({ template = null, defaults, preload = null }) {
  const editing = Boolean(template);
  const followers = template?.studentCount ?? 0;
  const locked = editing && followers > 0;

  const [form, setForm] = useState(() =>
    template
      ? { term: template.term._id, major: template.major, semester: String(template.semester), groupNumber: String(template.groupNumber), isPublished: true }
      : { ...defaults, term: defaults.term || preload?.options?.term?._id || '', isPublished: true }
  );
  const [rows, setRows] = useState(() => (template ? rowsOf(template) : [])); // [{ offering, lectureGroup, tutorialGroup, labGroup }] (ids)
  // `preload` = the options and the sibling templates the page already fetched together with the template: no second wait
  const [terms, setTerms] = useState(preload?.options?.terms ?? []);
  const [offerings, setOfferings] = useState(preload?.options?.offerings ?? []);
  const [loading, setLoading] = useState(!preload);
  const [loadError, setLoadError] = useState('');
  const [saveError, setSaveError] = useState('');
  // "offering|field" -> { owner, exchange, replacement } for groups taken from other study groups (pending until save)
  const [takes, setTakes] = useState({});
  const [pendingTake, setPendingTake] = useState(null); // the take waiting for confirmation
  const [saving, setSaving] = useState(false);
  const [siblings, setSiblings] = useState(preload?.siblings ?? null); // the other templates of this term + major + semester (duplicate check)
  const preloaded = useRef(Boolean(preload)); // the first run of the two loading effects below is already answered
  const lastTerm = useRef(form.term);

  // Offerings depend on the term; "recommended" depends on major + semester.
  // When editing, the template's own groups must not count as "used by another template".
  useEffect(() => {
    if (preloaded.current) return undefined;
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
  }, [form.term, form.major, form.semester, template?._id]);

  // The study groups that already have a template (step 1: "7CS4 already has a template")
  useEffect(() => {
    if (preloaded.current) {
      preloaded.current = false; // from now on every change of term / major / semester loads again
      return undefined;
    }
    if (!form.term || !form.major || !form.semester) return undefined;
    let cancelled = false;
    setSiblings(null);
    fetchTemplates({ term: form.term, major: form.major, semester: form.semester, limit: 100 })
      .then((data) => !cancelled && setSiblings(data.items.filter((t) => t._id !== template?._id)))
      .catch(() => !cancelled && setSiblings([])); // the server still refuses a duplicate on save
    return () => {
      cancelled = true;
    };
  }, [form.term, form.major, form.semester, template?._id]);

  // A new template with no group number yet gets the next free one
  useEffect(() => {
    if (editing || !siblings || form.groupNumber) return;
    setForm((f) => ({ ...f, groupNumber: String(Math.max(0, ...siblings.map((t) => t.groupNumber)) + 1) }));
  }, [editing, siblings, form.groupNumber]);

  // Offerings belong to one term: switching term empties the course rows
  useEffect(() => {
    if (lastTerm.current && form.term && lastTerm.current !== form.term) {
      setRows([]);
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
    if (clash) return { reason: clash, clash: true };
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

  /**
   * One course part's groups for the radio list (it replaces the old clickable timetable), each with its state:
   *   current · free ("n seats left") · swap (another study group's, can be taken) · clash · full · blocked (cannot be taken)
   * Same rules as the old grid: free groups clash-checked against our other classes, owned ones through takeOption.
   */
  const optionsFor = (row, type, field) => {
    const others = chosen.filter((c) => !(c.offering === row.offering && c.field === field)).flatMap((c) => c.sessions);
    return row.offeringDoc.groups
      .filter((g) => g.type === type && (g._id === row[field]?._id || !(usedHere.has(g._id) && !g.usedBy)))
      .map((g) => {
        const current = g._id === row[field]?._id;
        const clashText = clashWithText(g, others);
        if (current) return { group: g, state: 'current', clashText, take: takes[`${row.offering}|${field}`] ?? null };
        if (!g.usedBy) {
          if (clashText) return { group: g, state: 'clash', clashText };
          // An edited template's students all move into the new group (the server takes their seats)
          if (followers > 0 && followers > g.remainingCapacity) return { group: g, state: 'full' };
          return { group: g, state: 'free', onPick: () => setGroup(row.offering, field, g._id) };
        }
        const opt = takeOption(g, row.offering, field, others);
        if (opt.reason) return opt.clash ? { group: g, state: 'clash', clashText } : { group: g, state: 'blocked', reason: opt.reason };
        return { group: g, state: 'swap', onPick: () => setPendingTake({ offering: row.offering, field, group: g, owner: g.usedBy, code: row.course.code, ...opt }) };
      });
  };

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

  /** Why a course can't be added ('' when it can): all groups of one of its parts belong to others and none can be taken. */
  const addBlockedReason = (o) => {
    const { blocked, owners } = addCheck(o);
    if (blocked.length === 0) return '';
    const parts = blocked.map((t) => TYPE_LABEL[t].toLowerCase()).join(' and ');
    return `All its ${parts} groups belong to ${owners}. Ask an administrator to add one in Course offerings.`;
  };

  /** The same, short, for a one-line list: "No free lab" / "No free tutorial or lab" ('' when it can be added). */
  const addBlockedShort = (o) => {
    const { blocked } = addCheck(o);
    return blocked.length ? `No free ${blocked.map((t) => TYPE_LABEL[t].toLowerCase()).join(' or ')}` : '';
  };

  // A course is added on free groups. If a part has no free group but one can be taken, that part starts empty and
  // the coordinator takes one in step 3. If nothing can be taken for a part, the course is not added.
  const addCourse = (offeringId) => {
    const o = offeringById.get(offeringId);
    if (!o || addCheck(o).blocked.length > 0) return;
    setRows((rs) => [...rs, startingGroups(o, chosenSessions, usedHere)]);
  };

  // Choosing a group: a free one cancels any take planned for that part; a confirmed take records what the owner gets
  function setGroup(offeringId, field, groupId, take = null) {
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
    return `${p.offering}|${p.group._id}`; // the picked group's key (the grid's dashed highlight)
  };
  const removeCourse = (offeringId) => {
    setRows((rs) => rs.filter((r) => r.offering !== offeringId));
    setTakes((tk) => Object.fromEntries(Object.entries(tk).filter(([k]) => !k.startsWith(`${offeringId}|`))));
  };

  const groupNumber = Number(form.groupNumber);
  const groupNumberError = form.groupNumber !== '' && (!Number.isInteger(groupNumber) || groupNumber < 1) ? 'Use a whole number of 1 or more' : '';
  const studyGroup = studyGroupLabel({ ...form, groupNumber: groupNumberError ? '' : form.groupNumber });
  const duplicate = siblings?.find((t) => t.groupNumber === groupNumber) ?? null;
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
  /** Every part this course needs has a group. */
  const rowComplete = (r) => GROUP_FIELDS.every(([type, field]) => r[field] || !r.offeringDoc.groups.some((g) => g.type === type));

  const headerValid = Boolean(form.term && form.major && form.semester && Number.isInteger(groupNumber) && groupNumber >= 1) && !duplicate;
  const groupsValid = rows.length > 0 && clashes.length === 0 && takenByOthers.length === 0 && unchosen.length === 0;
  const canSave = headerValid && groupsValid;
  const creditHours = fullRows.reduce((sum, r) => sum + (r.course.creditHours ?? 0), 0);

  // A save error is about the data that was sent: once anything changes, it no longer applies
  useEffect(() => setSaveError(''), [form, rows]);

  const pendingText = Object.values(takes).map((t) =>
    t.exchange
      ? `${t.owner} gets this template's ${groupLabel(t.replacement)} in exchange.`
      : `${t.owner} moves to ${groupLabel(t.replacement)} (${sessionsText(t.replacement)}).`
  );
  // The step-3/4 messages (the save error is shown on its own, right above the buttons)
  const messages = [
    loadError && { tone: 'danger', title: 'Could not load the offerings', text: loadError },
    clashes.length > 0 && { tone: 'danger', title: 'Timetable clash', text: `${clashes.join('; ')}. Pick other groups so no two classes meet at the same time.` },
    takenByOthers.length > 0 && { tone: 'danger', title: 'Group already taken', text: `${takenByOthers.join('; ')}. Each study group needs its own tutorial and lab groups.` },
    pendingText.length > 0 && { tone: 'info', title: 'Changes to other study groups when you save', text: pendingText.join(' ') },
  ].filter(Boolean);

  /** publish: true / false (Save draft) */
  const save = async (publish) => {
    setSaving(true);
    setSaveError('');
    const body = {
      term: form.term,
      major: form.major,
      semester: Number(form.semester),
      groupNumber,
      isPublished: publish,
      entries: rows.map(({ offering, lectureGroup, tutorialGroup, labGroup }) => ({ offering, lectureGroup, tutorialGroup, labGroup })),
      takes: Object.entries(takes).map(([k, t]) => {
        const [offering, field] = k.split('|');
        return { offering, field, ...(!t.exchange && { replacement: t.replacement._id }) };
      }),
    };
    try {
      const saved = editing ? await updateTemplate(template._id, body) : await createTemplate(body);
      const moved = (saved.moves ?? []).map((m) => ` ${m.studyGroup} moved to ${TYPE_LABEL[m.type]} ${m.groupNumber}.`).join('');
      return { saved, message: `Template ${saved.studyGroup} ${editing ? 'saved' : 'created'}${publish ? ' and published' : ' as a draft'}.${moved}` };
    } catch (err) {
      setSaveError(errorMessage(err));
      return null;
    } finally {
      setSaving(false);
    }
  };

  // Students follow this published template: it can't go back to draft (the old pop-up's locked "Published" box)
  const draftLocked = locked && template.isPublished;

  return {
    editing, followers, locked, draftLocked,
    form, set, setForm, rows, fullRows, terms, offerings, loading, loadError,
    takes, pendingTake, setPendingTake, confirmTake, saving, saveError, save,
    siblings, duplicate, groupNumberError, studyGroup,
    chosenSessions, clashes, takenByOthers, unchosen, messages, creditHours,
    optionsFor, addCourse, removeCourse, addBlockedReason, addBlockedShort, rowComplete,
    headerValid, groupsValid, canSave,
  };
}
