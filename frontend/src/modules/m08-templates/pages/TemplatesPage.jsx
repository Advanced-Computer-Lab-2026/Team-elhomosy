import { useEffect, useMemo, useRef, useState } from 'react';
import { Link, useSearchParams } from 'react-router-dom';
import { Alert, Badge, Button, Card, EmptyState, FlowSteps, Icon, PageHeader, Spinner, StatusBadge, Tabs } from '../../../components/ui';
import { errorMessage } from '../../../api/client';
import { fetchTemplate, fetchTemplateOptions, fetchTemplates } from '../api';
import { GROUP_FIELDS, TYPE_SHORT, studyGroupLabel } from '../schedule';
import WeekGrid from '../components/WeekGrid';
import InlinePicker from '../components/InlinePicker';
import { NORMAL_FLOW } from '../flow';
import '../templates.css';

const MAJOR_OPTIONS = ['CS', 'DMET'].map((m) => ({ value: m, label: m }));
const SEMESTER_OPTIONS = Array.from({ length: 10 }, (_, i) => ({ value: String(i + 1), label: String(i + 1) }));

/** The template's chosen groups as WeekGrid sessions, tagged "LEC 1" / "TUT 1" / "LAB 2" (one colour per course). */
const weekOf = (entries) =>
  entries.flatMap((row, i) =>
    GROUP_FIELDS.flatMap(([, field]) => {
      const group = row[field];
      if (!group) return [];
      return group.sessions.map((s) => ({
        ...s,
        code: row.course.code,
        name: row.course.name,
        type: group.type,
        color: i % 5,
        tag: `${TYPE_SHORT[group.type]} ${group.groupNumber}`,
      }));
    })
  );

const shortDate = (d) => new Date(d).toLocaleDateString('en-GB', { day: 'numeric', month: 'short' });
const plural = (n, word) => `${n} ${word}${n === 1 ? '' : 's'}`;

/**
 * Schedule templates (Module 8, coordinator), step 1 of the normal students' flow. One card, as tall as the screen:
 *   pickers  Term · Major · Semester (compact single-choice buttons)
 *   tabs     the study groups of that major + semester (7CS1 · 7CS2 ...): a green check = published, a "Draft" pill =
 *            not published yet ("+ New template" in the header makes the next group)
 *   body     the chosen group: name + status + "Updated <date>", courses / credit hours / students, the "Students"
 *            and "Edit template" buttons, then its week (WeekGrid, blocks tagged "LEC 1")
 * "+ New template" opens /templates/new preset to this term, major, semester and next group (req 28);
 * "Edit template" opens /templates/:id/edit (req 29).
 * The choice lives in the URL (?term=&major=&semester=&group=) so refresh and shared links keep it.
 */
export default function TemplatesPage() {
  const [params, setParams] = useSearchParams();
  const termId = params.get('term') ?? '';
  const major = params.get('major') ?? 'CS';
  const semester = params.get('semester') ?? '7';
  const groupParam = params.get('group');

  const [terms, setTerms] = useState([]);
  const [templates, setTemplates] = useState([]);
  const [listLoading, setListLoading] = useState(true);
  const [listError, setListError] = useState('');
  const [template, setTemplate] = useState(null);
  const [detailLoading, setDetailLoading] = useState(false);
  const [detailError, setDetailError] = useState('');

  const update = (changes) =>
    setParams(
      (prev) => {
        const next = new URLSearchParams(prev);
        Object.entries(changes).forEach(([k, v]) => (v == null || v === '' ? next.delete(k) : next.set(k, String(v))));
        return next;
      },
      { replace: true }
    );

  // Terms for the picker (and the current term when none is chosen yet)
  useEffect(() => {
    fetchTemplateOptions()
      .then((data) => {
        setTerms(data.terms);
        if (!termId) update({ term: data.term._id });
      })
      .catch((err) => setListError(errorMessage(err)));
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, []);

  // Templates of the chosen term + major + semester -> the group chips
  useEffect(() => {
    if (!termId) return;
    let cancelled = false;
    setListLoading(true);
    setListError('');
    fetchTemplates({ term: termId, major, semester, limit: 100 })
      .then((data) => !cancelled && setTemplates(data.items))
      .catch((err) => !cancelled && setListError(errorMessage(err)))
      .finally(() => !cancelled && setListLoading(false));
    return () => {
      cancelled = true;
    };
  }, [termId, major, semester]);

  // The tabs: the study groups that have a template ("+ New template" makes the next one)
  const nextGroupNumber = String(Math.max(0, ...templates.map((t) => t.groupNumber)) + 1);
  const selected = useMemo(() => templates.find((t) => String(t.groupNumber) === groupParam) ?? templates[0] ?? null, [templates, groupParam]);

  // The selected template with its sessions
  useEffect(() => {
    if (!selected) {
      setTemplate(null);
      return;
    }
    let cancelled = false;
    setDetailLoading(true);
    setDetailError('');
    fetchTemplate(selected._id)
      .then((t) => !cancelled && setTemplate(t))
      .catch((err) => !cancelled && setDetailError(errorMessage(err)))
      .finally(() => !cancelled && setDetailLoading(false));
    return () => {
      cancelled = true;
    };
  }, [selected]);


  const sessions = useMemo(() => (template ? weekOf(template.entries) : []), [template]);
  const creditHours = template?.entries.reduce((sum, e) => sum + (e.course.creditHours ?? 0), 0) ?? 0;
  const addLabel = studyGroupLabel({ semester, major, groupNumber: nextGroupNumber });

  // The editor pages (reqs 28-29): a new template preset to this term + major + semester (+ group), or edit one
  const newLink = (group = nextGroupNumber) => `/templates/new?${new URLSearchParams({ term: termId, major, semester, group })}`;

  // Tabs: after an arrow key, focus follows the newly selected tab.
  const tabsRef = useRef(null);
  const byKey = useRef(false);
  const tabValue = selected ? String(selected.groupNumber) : null;
  useEffect(() => {
    if (!byKey.current) return;
    byKey.current = false;
    tabsRef.current?.querySelector('[role="tab"][aria-selected="true"]')?.focus();
  }, [tabValue]);
  const onTab = (id) => update({ group: id });
  const tabs = [
    ...templates.map((t) => ({
      id: String(t.groupNumber),
      label: (
        <span className="m08-tpl__tab">
          {t.studyGroup}
          {t.isPublished ? (
            <span className="m08-tpl__tick">
              <Icon name="check" size={14} aria-hidden="true" />
              <span className="ot-sr-only">Published</span>
            </span>
          ) : (
            <Badge tone="neutral" dot={false}>
              Draft
            </Badge>
          )}
        </span>
      ),
    })),
  ];

  let body;
  if (listLoading || (!termId && !listError)) {
    body = <Spinner />;
  } else if (listError) {
    body = null;
  } else if (templates.length === 0) {
    body = (
      <EmptyState
        icon="grid"
        title={`No study groups for ${major} semester ${semester} yet`}
        description={`Create ${addLabel}'s standard weekly schedule to start the first study group.`}
        action={
          <Button size="sm" icon="plus" as={Link} to={newLink()}>
            Create template
          </Button>
        }
      />
    );
  } else if (selected) {
    body = (
      <>
        <div className="m08-tpl__head">
          <div className="m08-tpl__id">
            <div className="m08-tpl__titlerow">
              <h2 className="m08-tpl__title">{selected.studyGroup}</h2>
              <StatusBadge status={selected.isPublished ? 'Published' : 'Draft'} />
              <span className="ot-muted m08-tpl__updated">{`Updated ${shortDate(template?._id === selected._id ? template.updatedAt : selected.updatedAt)}`}</span>
            </div>
            <div className="m08-tpl__facts">
              <span className="m08-tpl__fact">
                <Icon name="book" size={15} />
                {template && template._id === selected._id
                  ? `${plural(template.entries.length, 'course')} · ${creditHours} credit hours`
                  : plural(selected.courseCodes.length, 'course')}
              </span>
              <span className="m08-tpl__fact">
                <Icon name="users" size={15} />
                {plural(selected.studentCount, 'student')}
              </span>
            </div>
          </div>
          <div className="m08-tpl__actions">
            {/* Req 30 lives on the Study groups page: opens it filtered to this study group */}
            <Button variant="secondary" icon="users" as={Link} to={`/student-groups?group=${encodeURIComponent(selected.studyGroup)}`}>
              Assign students
            </Button>
            <Button variant="secondary" icon="pencil" as={Link} to={`/templates/${selected._id}/edit`}>
              Edit template
            </Button>
          </div>
        </div>

        {detailError && <Alert tone="danger" title="Could not load this template">{detailError}</Alert>}
        {detailLoading && !template ? <Spinner /> : template && <WeekGrid sessions={sessions} />}
      </>
    );
  }

  return (
    <>
      <PageHeader
        title="Schedule templates"
        actions={
          <Button variant="primary" icon="plus" as={Link} to={newLink()} disabled={!termId}>
            New template
          </Button>
        }
      />
      <FlowSteps steps={NORMAL_FLOW} current={0} label="Normal students' scheduling steps" />

      <Card className="m08-tpl">
        <div className="m08-tpl__pickers">
          <InlinePicker
            label="Term"
            value={termId}
            options={terms.map((t) => ({ value: t._id, label: t.name, hint: t.isCurrent ? 'current' : undefined }))}
            onChange={(v) => update({ term: v, group: null })}
          />
          <InlinePicker label="Major" value={major} options={MAJOR_OPTIONS} onChange={(v) => update({ major: v, group: null })} />
          <InlinePicker label="Semester" value={semester} options={SEMESTER_OPTIONS} onChange={(v) => update({ semester: v, group: null })} />
        </div>

        {listError && <Alert tone="danger" title="Could not load the templates">{listError}</Alert>}

        {!listLoading && !listError && templates.length > 0 && (
          // capture phase: Tabs changes the value inside its own keydown handler, so the flag must be set first
          <div
            className="m08-tpl__tabs"
            ref={tabsRef}
            onKeyDownCapture={(e) => {
              if (e.key === 'ArrowLeft' || e.key === 'ArrowRight') byKey.current = true;
            }}
          >
            <Tabs tabs={tabs} value={tabValue} onChange={onTab} label={`Study groups of ${major} semester ${semester}`} />
          </div>
        )}

        {body}
      </Card>
    </>
  );
}
