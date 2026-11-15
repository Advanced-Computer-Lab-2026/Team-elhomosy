import { useEffect, useMemo, useState } from 'react';
import { Link, useSearchParams } from 'react-router-dom';
import {
  Alert, Button, Card, CardHeader, DataTable, EmptyState, KeyValue, NameCell, PageHeader, SegmentedControl, Select, Spinner, StatusBadge,
} from '../../../components/ui';
import { errorMessage } from '../../../api/client';
import { fetchTemplate, fetchTemplateOptions, fetchTemplates } from '../api';
import { GROUP_FIELDS, TYPE_LABEL, sessionsText, toCalendarSessions } from '../schedule';
import WeekGrid from '../components/WeekGrid';
import TemplateModal from '../components/TemplateModal';

const MAJOR_OPTIONS = ['CS', 'DMET'];
const SEMESTER_OPTIONS = Array.from({ length: 10 }, (_, i) => ({ value: String(i + 1), label: `Semester ${i + 1}` }));

/**
 * Schedule templates (Module 8, coordinator).
 * Pick term + major + semester, then a group (G1, G2...) to see its weekly schedule.
 * "New template" opens the create pop-up (req 28); "Edit template" opens the same pop-up for the selected one (req 29).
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
  const [modal, setModal] = useState(null); // null | 'create' | 'edit'
  const [reload, setReload] = useState(0);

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
  }, [termId, major, semester, reload]);

  const selected = useMemo(
    () => templates.find((t) => String(t.groupNumber) === groupParam) ?? templates[0] ?? null,
    [templates, groupParam]
  );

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

  const sessions = useMemo(() => (template ? toCalendarSessions(template.entries) : []), [template]);
  const creditHours = template?.entries.reduce((sum, e) => sum + (e.course.creditHours ?? 0), 0) ?? 0;
  const nextGroupNumber = String(Math.max(0, ...templates.map((t) => t.groupNumber)) + 1);

  const onSaved = (t) => {
    setModal(null);
    update({ term: t.term._id, major: t.major, semester: t.semester, group: t.groupNumber });
    setReload((n) => n + 1);
  };

  return (
    <>
      <PageHeader
        title="Schedule templates"
        subtitle="The standard weekly schedule of each study group of normal students."
        actions={
          <Button variant="primary" icon="plus" onClick={() => setModal('create')} disabled={!termId}>
            New template
          </Button>
        }
      />

      <Card>
        <CardHeader title="Study group" icon="grid" />
        <div className="ot-col">
          <div className="ot-grid ot-grid--3">
            <Select
              label="Term"
              options={terms.map((t) => ({ value: t._id, label: t.isCurrent ? `${t.name} (current)` : t.name }))}
              value={termId}
              onChange={(v) => update({ term: v, group: null })}
            />
            <Select label="Major" options={MAJOR_OPTIONS} value={major} onChange={(v) => update({ major: v, group: null })} />
            <Select label="Semester" options={SEMESTER_OPTIONS} value={semester} onChange={(v) => update({ semester: v, group: null })} />
          </div>

          {listError && <Alert tone="danger" title="Could not load the templates">{listError}</Alert>}
          {listLoading ? (
            <Spinner />
          ) : templates.length > 0 ? (
            <div className="ot-row">
              <SegmentedControl
                label="Group"
                options={templates.map((t) => ({ value: t._id, label: `G${t.groupNumber}`, icon: t.isPublished ? 'checkCircle' : undefined }))}
                value={selected?._id}
                onChange={(id) => update({ group: templates.find((t) => t._id === id)?.groupNumber })}
              />
              <span className="ot-muted">A tick marks a published template.</span>
            </div>
          ) : (
            !listError && (
              <EmptyState
                icon="grid"
                title={`No templates for ${major} semester ${semester} yet`}
                description="Create the first group's standard schedule."
                action={<Button size="sm" icon="plus" onClick={() => setModal('create')}>New template</Button>}
              />
            )
          )}
        </div>
      </Card>

      {selected && (
        <Card>
          <CardHeader
            title={`${selected.studyGroup} · ${selected.major} · Semester ${selected.semester} · Group ${selected.groupNumber}`}
            icon="calendar"
            action={
              <div className="ot-row" style={{ gap: 'var(--space-2)' }}>
                <StatusBadge status={selected.isPublished ? 'Published' : 'Draft'} />
                {/* Req 30 lives on the Student groups page; this opens it filtered to this group's students */}
                <Button
                  size="sm"
                  icon="users"
                  as={Link}
                  to={`/student-groups?major=${selected.major}&semester=${selected.semester}&group=${selected.studyGroup}`}
                >
                  Manage students
                </Button>
                <Button size="sm" icon="pencil" onClick={() => setModal('edit')} disabled={!template || template._id !== selected._id}>
                  Edit template
                </Button>
              </div>
            }
          />
          {detailError && <Alert tone="danger" title="Could not load this template">{detailError}</Alert>}
          {detailLoading && !template ? (
            <Spinner />
          ) : (
            template && (
              <div className="ot-col" style={{ gap: 'var(--space-4)' }}>
                <div className="ot-grid ot-grid--4">
                  <KeyValue label="Term" icon="calendar" value={template.term.name} />
                  <KeyValue label="Courses" icon="book" value={`${template.entries.length} · ${creditHours} credit hours`} />
                  <KeyValue label="Students" icon="users" value={template.studentCount} />
                  <KeyValue label="Last updated" icon="clock" value={new Date(template.updatedAt).toLocaleString()} />
                </div>

                <div className="ot-legend">
                  {template.entries.map((e, i) => (
                    <span key={e.offering} className="ot-legend__item">
                      <span className="ot-legend__swatch" style={{ background: `var(--course-${(i % 5) + 1}-bg)` }} />
                      {e.course.code}
                    </span>
                  ))}
                </div>

                <WeekGrid sessions={sessions} />

                <DataTable
                  caption="Courses in this template"
                  rows={template.entries}
                  rowKey="offering"
                  columns={[
                    { key: 'course', header: 'Course', render: (e) => <NameCell name={e.course.code} sub={e.course.name} /> },
                    ...GROUP_FIELDS.map(([type, field]) => ({
                      key: field,
                      header: TYPE_LABEL[type],
                      render: (e) => (e[field] ? `${TYPE_LABEL[type]} ${e[field].groupNumber} · ${sessionsText(e[field])}` : '—'),
                    })),
                  ]}
                  empty={<EmptyState icon="book" title="No courses in this template" />}
                />
              </div>
            )
          )}
        </Card>
      )}

      <TemplateModal
        open={modal !== null}
        onClose={() => setModal(null)}
        onSaved={onSaved}
        defaults={{ term: termId, major, semester, groupNumber: nextGroupNumber }}
        template={modal === 'edit' ? template : null}
      />
    </>
  );
}
