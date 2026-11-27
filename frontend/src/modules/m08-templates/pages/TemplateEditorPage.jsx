import { useCallback, useEffect, useRef, useState } from 'react';
import { Link, useNavigate, useParams, useSearchParams } from 'react-router-dom';
import { Alert, BackLink, Button, Card, ConfirmDialog, Icon, PageState, Select, Skeleton, useToast } from '../../../components/ui';
import { parallel, useApi } from '../../../hooks';
import { fetchTemplate, fetchTemplateOptions, fetchTemplates } from '../api';
import { shortDay } from '../schedule';
import { groupLabel, students } from '../templateEditor';
import useTemplateEditor from '../useTemplateEditor';
import GroupsStep from '../components/GroupsStep';
import CoursePicker from '../components/CoursePicker';
import '../template-editor.css';

/**
 * MODULE 8 (reqs 28-29): create (/templates/new) or edit (/templates/:id/edit) a study group's standard weekly schedule,
 * on ONE page (it replaced the old TemplateModal pop-up; its rules live in useTemplateEditor). One card:
 *   top      Term · Major · Semester · Group number → "7CS4" (read-only text when editing)
 *   left     "Courses": the chosen courses (open one to pick its groups) + "Add course" (a searchable menu,
 *            the courses for this major + semester first)
 *   right    "7CS4's week"
 * Footer: Save draft · Publish template. /templates/new takes ?term=&major=&semester=&group= as presets.
 * Leaving with unsaved changes (Cancel, the browser's back button, a link, closing the tab) asks "Discard changes?" first.
 */

const MAJOR_OPTIONS = ['CS', 'DMET'];
const SEMESTER_OPTIONS = Array.from({ length: 10 }, (_, i) => ({ value: String(i + 1), label: `Semester ${i + 1}` }));

const templatesLink = ({ term, major, semester, groupNumber }) =>
  `/templates?${new URLSearchParams(Object.entries({ term, major, semester, group: groupNumber }).filter(([, v]) => v))}`;

/** The editor's first view: the template (when editing), the options and the sibling templates, all in one wait. */
function loadEditor(id, defaults) {
  const siblingsOf = (term, major, semester, exclude) =>
    fetchTemplates({ term: term || undefined, major, semester, limit: 100 })
      .then((d) => d.items.filter((t) => t._id !== exclude))
      .catch(() => []); // the server still refuses a duplicate on save
  const optionsOf = (term, major, semester, exclude) => fetchTemplateOptions({ term: term || undefined, major, semester, exclude });
  if (!id) {
    // new: everything the form needs is in the URL (or the current term), so both start now
    return parallel({
      options: () => optionsOf(defaults.term, defaults.major, defaults.semester),
      siblings: () => siblingsOf(defaults.term, defaults.major, defaults.semester),
    }).then(({ options, siblings }) => ({ template: null, preload: { options, siblings } }));
  }
  // editing: the term, major and semester are the template's own, so the two follow the template at once, together
  return fetchTemplate(id).then((template) =>
    parallel({
      options: () => optionsOf(template.term._id, template.major, String(template.semester), template._id),
      siblings: () => siblingsOf(template.term._id, template.major, String(template.semester), template._id),
    }).then(({ options, siblings }) => ({ template, preload: { options, siblings } }))
  );
}

/** The page's shape while it loads: the study-group row, the courses on the left, the week on the right. */
function EditorSkeleton() {
  return (
    <Card className="m08-ed-card" role="status" aria-busy="true" aria-label="Loading">
      <div className="ot-row" aria-hidden="true">
        {[0, 1, 2, 3].map((i) => (
          <Skeleton key={i} width={120} height={40} />
        ))}
      </div>
      <hr className="m08-ed-divider" />
      <div className="ot-grid ot-grid--2" aria-hidden="true">
        <div className="ot-col">
          {[0, 1, 2].map((i) => (
            <Skeleton key={i} width="100%" height={56} />
          ))}
        </div>
        <Skeleton width="100%" height={320} />
      </div>
    </Card>
  );
}

export default function TemplateEditorPage() {
  const { id } = useParams();
  const [params] = useSearchParams();
  const defaults = {
    term: params.get('term') ?? '',
    major: params.get('major') ?? 'CS',
    semester: params.get('semester') ?? '7',
    groupNumber: params.get('group') ?? '',
  };
  const q = useApi(() => loadEditor(id, defaults), [id]);

  if (!q.ready) {
    // the frame at once (back link, title, Cancel); the content area is the skeleton or the error with "Try again"
    return (
      <div className="m08-ed">
        <BackLink to="/templates" label="Templates" />
        <header className="m08-ed-head">
          <h1 className="m08-ed-title">{id ? 'Edit Template' : 'New Template'}</h1>
          <Button variant="secondary" icon="x" as={Link} to="/templates">
            Cancel
          </Button>
        </header>
        <PageState request={q} skeleton={<EditorSkeleton />} errorTitle="Could not open this template" />
      </div>
    );
  }
  return <TemplateEditor key={id ?? 'new'} template={q.data.template} defaults={defaults} preload={q.data.preload} />;
}

function TemplateEditor({ template, defaults, preload }) {
  const ed = useTemplateEditor({ template, defaults, preload });
  const navigate = useNavigate();
  const toast = useToast();
  const [activeId, setActiveId] = useState(null); // the course open in the list (null = all closed)
  const [justPicked, setJustPicked] = useState(null); // groupKey of the last pick (dashed on the grid)
  const [leaveTo, setLeaveTo] = useState(null); // where "Discard changes?" goes: a path, or 'back'
  const [touched, setTouched] = useState(false); // the top-row fields changed by hand

  // ------------------------------------------------------------ unsaved changes
  const initialRows = useRef(JSON.stringify(ed.rows));
  const autoAdding = useRef(false); // the default course is being added: not a change by the user
  const dirty = touched || (JSON.stringify(ed.rows) !== initialRows.current && !autoAdding.current) || Object.keys(ed.takes).length > 0;
  const bypass = useRef(false); // set right before leaving on purpose (after a save or "Discard")
  const dirtyRef = useRef(dirty);
  dirtyRef.current = dirty;
  const [savingAs, setSavingAs] = useState(null); // true = publishing, false = saving a draft
  const setField = (key) => (value) => {
    setTouched(true);
    ed.set(key)(value);
  };

  // Closing / reloading the tab: the browser's own warning
  useEffect(() => {
    if (!dirty) return undefined;
    const onUnload = (e) => {
      if (bypass.current) return;
      e.preventDefault();
      e.returnValue = '';
    };
    window.addEventListener('beforeunload', onUnload);
    return () => window.removeEventListener('beforeunload', onUnload);
  }, [dirty]);

  // The browser's back button: one extra history entry for this page, so "back" lands here and can ask first.
  // (The app uses <BrowserRouter>, which has no navigation blocker.)
  const guarded = useRef(false);
  useEffect(() => {
    if (!dirty || guarded.current) return;
    guarded.current = true;
    window.history.pushState(window.history.state, '', window.location.href);
  }, [dirty]);
  useEffect(() => {
    const onPop = () => {
      if (!guarded.current || bypass.current) return;
      if (!dirtyRef.current) {
        // the changes were undone: just go back past this page's extra entry
        bypass.current = true;
        window.history.back();
        return;
      }
      window.history.pushState(window.history.state, '', window.location.href);
      setLeaveTo('back');
    };
    window.addEventListener('popstate', onPop);
    return () => window.removeEventListener('popstate', onPop);
  }, []);

  // Links anywhere on the page (sidebar, bell, "Open 7CS4's template"): ask first when something changed
  useEffect(() => {
    if (!dirty) return undefined;
    const onClick = (e) => {
      if (bypass.current || e.defaultPrevented || e.button !== 0 || e.metaKey || e.ctrlKey || e.shiftKey || e.altKey) return;
      const a = e.target.closest?.('a[href]');
      if (!a || a.target === '_blank' || a.origin !== window.location.origin) return;
      e.preventDefault();
      e.stopPropagation();
      setLeaveTo(a.pathname + a.search);
    };
    document.addEventListener('click', onClick, true);
    return () => document.removeEventListener('click', onClick, true);
  }, [dirty]);

  // replace: after a save, so the browser's Back can't reopen the submitted form
  const leave = useCallback(
    (to, { replace = false } = {}) => {
      bypass.current = true;
      if (to === 'back') {
        window.history.go(guarded.current ? -2 : -1);
        return;
      }
      if (replace && guarded.current) {
        // drop this page's extra entry (see above) first, then replace the editor's own entry with the list
        window.addEventListener('popstate', () => navigate(to, { replace: true }), { once: true });
        window.history.back();
        return;
      }
      navigate(to, { replace: replace || guarded.current });
    },
    [navigate]
  );
  const backToList = templatesLink({ ...ed.form, groupNumber: ed.editing ? template.groupNumber : defaults.groupNumber });
  const cancel = () => (dirty ? setLeaveTo(backToList) : leave(backToList));

  // ------------------------------------------------------------ the course list
  // Every course starts closed (so "+ Add course" is in view); one opens when it is added or clicked.
  useEffect(() => {
    if (activeId !== null && !ed.fullRows.some((r) => r.offering === activeId)) setActiveId(null); // the open course was removed
  }, [ed.fullRows, activeId]);
  // A new template starts with one course (the first one marked for this major + semester that can be added), so the
  // page never opens empty. Again after the major / semester / term changes, if no course is chosen.
  const autoKey = useRef(null);
  useEffect(() => {
    if (ed.editing || ed.loading || ed.rows.length > 0) return;
    const key = `${ed.form.term}|${ed.form.major}|${ed.form.semester}`;
    if (autoKey.current === key) return;
    const first = ed.offerings.find((o) => o.eligible && !ed.addBlockedReason(o));
    if (!first) return;
    autoKey.current = key;
    autoAdding.current = true;
    ed.addCourse(first._id);
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [ed.editing, ed.loading, ed.rows.length, ed.offerings, ed.form.term, ed.form.major, ed.form.semester]);
  useEffect(() => {
    if (!autoAdding.current) return;
    autoAdding.current = false;
    initialRows.current = JSON.stringify(ed.rows); // the default course is the starting point
  }, [ed.rows]);

  const addCourse = (offeringId) => {
    ed.addCourse(offeringId);
    setActiveId(offeringId);
    setJustPicked(null);
  };

  // ------------------------------------------------------------ why "Publish template" / "Save draft" can't be used yet
  const firstUnchosen = ed.unchosen[0];
  const headerReason =
    !ed.form.term || !ed.form.major || !ed.form.semester || ed.form.groupNumber === ''
      ? 'Fill in the term, major, semester and group number'
      : ed.groupNumberError || (ed.duplicate ? `${ed.studyGroup} already has a template` : ed.siblings === null ? 'Checking the study group…' : '');
  const publishReason =
    headerReason ||
    (ed.rows.length === 0
      ? 'Choose at least one course'
      : firstUnchosen
        ? `Pick ${firstUnchosen}${ed.unchosen.length > 1 ? ` and ${ed.unchosen.length - 1} more` : ''}`
        : ed.clashes.length
          ? 'Fix the clash first: two classes meet at the same time'
          : ed.takenByOthers.length
            ? 'A group used by another study group is still chosen'
            : '');
  const draftReason = ed.draftLocked ? `${students(ed.followers)} follow this published template, so it can't go back to draft` : publishReason || undefined;

  const save = async (asPublished) => {
    setSavingAs(asPublished);
    const result = await ed.save(asPublished);
    if (!result) return;
    toast(result.message);
    leave(templatesLink({ ...ed.form, groupNumber: String(result.saved.groupNumber) }), { replace: true });
  };

  // ------------------------------------------------------------ header
  const t = ed.terms.find((x) => x._id === ed.form.term);
  const headerOk = !headerReason;
  // the save error is shown on its own; the "changes to other study groups" line sits under the week
  const alerts = ed.messages.filter((m) => m.tone !== 'info');

  return (
    <div className="m08-ed">
      {/* the list as it was left (state / trail), else this study group's term + major + semester */}
      <BackLink to={backToList} label="Templates" />
      <header className="m08-ed-head">
        <h1 className="m08-ed-title">
          {ed.editing ? 'Edit Template ' : 'New Template '}
          {(headerOk || ed.editing) && <span className="m08-ed-title__group">{headerOk ? ed.studyGroup : template.studyGroup}</span>}
        </h1>
        <Button variant="secondary" icon="x" onClick={cancel}>
          Cancel
        </Button>
      </header>

      <Card className="m08-ed-card">
        <StudyGroupRow ed={ed} setField={setField} termName={t?.name} />
        <hr className="m08-ed-divider" />
        {ed.loading && ed.offerings.length === 0 ? (
          <Skeleton width="100%" height={320} /> // only when the term / major / semester changes and its offerings load
        ) : (
          <GroupsStep
            ed={ed}
            openId={activeId}
            onOpen={(id) => {
              setActiveId(id);
              setJustPicked(null);
            }}
            justPicked={justPicked}
            onPicked={setJustPicked}
            changes={<OtherGroupsChanges ed={ed} />}
            addCourse={
              ed.offerings.length === 0 ? (
                <p className="m08-ed-muted">{`No published offerings in this term yet. The admin publishes them in Course offerings.`}</p>
              ) : (
                <CoursePicker ed={ed} forLabel={`${ed.form.major} semester ${ed.form.semester}`} onAdd={addCourse} variant={ed.fullRows.length ? 'secondary' : 'primary'} />
              )
            }
          />
        )}
      </Card>

      {alerts.map((m) => (
        <Alert key={m.title} tone={m.tone} title={m.title}>
          {m.text}
        </Alert>
      ))}
      {ed.saveError && (
        <Alert tone="danger" title={ed.editing ? 'Could not save the template' : 'Could not create the template'}>
          {ed.saveError}
        </Alert>
      )}

      <div className="m08-ed-foot">
        <Button variant="secondary" onClick={() => save(false)} disabled={Boolean(draftReason) || ed.saving} title={draftReason} loading={ed.saving && savingAs === false}>
          Save draft
        </Button>
        <Button
          variant="primary"
          icon="check"
          onClick={() => save(true)}
          disabled={Boolean(publishReason) || ed.saving}
          title={publishReason || undefined}
          loading={ed.saving && savingAs === true}
        >
          Publish template
        </Button>
      </div>

      {/* Taking another study group's tutorial/lab: say exactly who gets what before it is planned */}
      <ConfirmDialog
        open={Boolean(ed.pendingTake)}
        onClose={() => ed.setPendingTake(null)}
        onConfirm={() => setJustPicked(ed.confirmTake())}
        tone="info"
        title={ed.pendingTake ? `Move ${groupLabel(ed.pendingTake.group)} from ${ed.pendingTake.owner} to ${ed.studyGroup}?` : ''}
        confirmLabel="Move it"
      >
        {ed.pendingTake && <TakeDetails ed={ed} p={ed.pendingTake} />}
      </ConfirmDialog>

      <ConfirmDialog
        open={leaveTo !== null}
        onClose={() => setLeaveTo(null)}
        onConfirm={() => {
          const to = leaveTo;
          setLeaveTo(null);
          leave(to);
        }}
        title="Discard Changes?"
        confirmLabel="Discard"
      >
        {`Your changes to ${headerOk ? ed.studyGroup : 'this template'} are not saved. Leave anyway?`}
      </ConfirmDialog>
    </div>
  );
}

/* ------------------------------------------------------------ the take confirmation (moved from the pop-up) */

function TakeDetails({ ed, p }) {
  const owners = p.group.ownerStudents ?? 0;
  return (
    <div className="m08-ed-take">
      <span className="m08-ed-take__label">After you save</span>
      <dl className="m08-ed-take__list">
        <div>
          <dt className="ot-mono">{ed.studyGroup}</dt>
          <dd>
            <span>gets</span> <strong>{groupLabel(p.group)}</strong>
            <span className="m08-ed-take__when">{shortWhen(p.group)}</span>
          </dd>
        </div>
        <div>
          <dt className="ot-mono">{p.owner}</dt>
          <dd>
            <span>{p.exchange ? 'gets' : 'moves to'}</span> <strong>{groupLabel(p.replacement)}</strong>
            <span className="m08-ed-take__when">
              {shortWhen(p.replacement)}
              {!p.exchange && owners > 0 ? ` · its ${students(owners)} move too` : ''}
            </span>
          </dd>
        </div>
      </dl>
      {!p.exchange && p.alternatives.length > 1 && (
        <Select
          label={`Move ${p.owner} to another ${p.group.type}`}
          options={p.alternatives.map((g) => ({ value: g._id, label: `${groupLabel(g)} · ${shortWhen(g)} · ${g.remainingCapacity} seats left` }))}
          value={p.replacement._id}
          onChange={(gid) => ed.setPendingTake((cur) => ({ ...cur, replacement: cur.alternatives.find((g) => g._id === gid) }))}
        />
      )}
      <span className="m08-ed-take__note">Nothing changes until you save. Both timetables are checked again then.</span>
    </div>
  );
}

/* ------------------------------------------------------------ "When you save: 7CS1 moves to Tutorial 6 (Tue 11:45 · C7.203)" */

const shortWhen = (g) => g.sessions.map((s) => `${shortDay(s.day)} ${s.startTime} · ${s.room}`).join(', ');

function OtherGroupsChanges({ ed }) {
  const list = Object.values(ed.takes);
  if (list.length === 0) return null;
  return (
    <ul className="m08-ed-changes" aria-label="Changes to other study groups">
      {list.map((tk) => (
        <li key={`${tk.owner}-${tk.replacement._id}`}>
          <Icon name="info" size={14} />
          <span>
            {'When you save: '}
            {tk.exchange
              ? `${tk.owner} gets ${groupLabel(tk.replacement)} (${shortWhen(tk.replacement)}) in exchange`
              : `${tk.owner} moves to ${groupLabel(tk.replacement)} (${shortWhen(tk.replacement)})`}
          </span>
        </li>
      ))}
    </ul>
  );
}

/* ------------------------------------------------------------ top row: term · major · semester · group number */

/** The Group dropdown: 1 .. the next free number (and the one in the URL, if higher), as "5CS4" or "5CS3 · has a template". */
function groupOptions(ed, form, nextFree) {
  const taken = new Set((ed.siblings ?? []).map((x) => x.groupNumber));
  const last = Math.max(nextFree, Number(form.groupNumber) || 0, 1);
  const name = (n) => (form.semester && form.major ? `${form.semester}${form.major}${n}` : `Group ${n}`);
  return Array.from({ length: last }, (_, i) => i + 1).map((n) => ({ value: String(n), label: taken.has(n) ? `${name(n)} · has a template` : name(n) }));
}

function StudyGroupRow({ ed, setField, termName }) {
  const { form } = ed;
  const dup = ed.duplicate;
  const nextFree = Math.max(0, ...(ed.siblings ?? []).map((x) => x.groupNumber)) + 1;
  if (ed.editing) {
    return (
      <dl className="m08-ed-facts">
        <div>
          <dt>Term</dt>
          <dd>{termName ?? '—'}</dd>
        </div>
        <div>
          <dt>Major</dt>
          <dd>{form.major}</dd>
        </div>
        <div>
          <dt>Semester</dt>
          <dd>{form.semester}</dd>
        </div>
        <div>
          <dt>Group</dt>
          <dd>{form.groupNumber}</dd>
        </div>
        <div>
          <dt>Study group</dt>
          <dd className="ot-mono">{ed.studyGroup}</dd>
        </div>
      </dl>
    );
  }
  return (
    <div className="m08-ed-top">
      <div className="m08-ed-row">
        <div className="m08-ed-row__term">
          <Select
            label="Term"
            options={ed.terms.map((x) => ({ value: x._id, label: x.isCurrent ? `${x.name} (current)` : x.name }))}
            value={form.term}
            onChange={setField('term')}
          />
        </div>
        <div className="m08-ed-row__major">
          <Select label="Major" options={MAJOR_OPTIONS} value={form.major} onChange={setField('major')} />
        </div>
        <div className="m08-ed-row__sem">
          <Select label="Semester" options={SEMESTER_OPTIONS} value={form.semester} onChange={setField('semester')} />
        </div>
        <div className="m08-ed-row__num">
          {/* a dropdown like Term / Major / Semester: group 1 up to the next free one, named as study groups ("5CS4");
              a group that already has a template says so (picking it still shows "… already exists · Open …") */}
          <Select
            label="Group"
            options={groupOptions(ed, form, nextFree)}
            value={form.groupNumber}
            onChange={(v) => setField('groupNumber')(String(v))}
          />
        </div>
      </div>
      {ed.groupNumberError && (
        <div className="m08-ed-dupbox" role="alert">
          <Icon name="alert" size={16} />
          <span className="m08-ed-dupbox__text">{`Group number: ${ed.groupNumberError.toLowerCase()}.`}</span>
        </div>
      )}
      {!ed.groupNumberError && dup && (
        <div className="m08-ed-dupbox" role="alert">
          <Icon name="alert" size={16} />
          <span className="m08-ed-dupbox__text">
            <strong>{`${dup.studyGroup} already exists`}</strong>
            {termName ? ` in ${termName}.` : '.'}
          </span>
          <span className="m08-ed-dupbox__actions">
            <Button size="sm" variant="secondary" onClick={() => setField('groupNumber')(String(nextFree))}>
              {`Use ${form.semester}${form.major}${nextFree} instead`}
            </Button>
            <Button size="sm" variant="ghost" iconRight="arrowRight" as={Link} to={templatesLink({ ...form, groupNumber: String(dup.groupNumber) })}>
              {`Open ${dup.studyGroup}`}
            </Button>
          </span>
        </div>
      )}
    </div>
  );
}
