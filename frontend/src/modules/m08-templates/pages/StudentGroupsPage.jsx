import { useCallback, useEffect, useMemo, useRef, useState } from 'react';
import { Link, useSearchParams } from 'react-router-dom';
import { Alert, Avatar, Button, Checkbox, DataTable, EmptyState, FlowSteps, Icon, PageHeader, PageState, Pagination, SearchBar, Select, Skeleton, Tabs, useToast } from '../../../components/ui';
import { parallel, useApi } from '../../../hooks';
import { errorMessage } from '../../../api/client';
import { assignStudents, fetchGroupStudents, fetchTemplate, fetchTemplates } from '../api';
import { NORMAL_FLOW, parseStudyGroup } from '../flow';
import GroupMenu from '../components/GroupMenu';
import '../study-groups.css';

/**
 * Study groups (Module 8, req 30, coordinator): put this term's normal students in a study group. A study group is a
 * PUBLISHED template of one major + semester; a student in it follows its timetable, and moving a student moves
 * their seats with them (the server does it, all or nothing).
 * One card in two columns:
 *   left   the majors and their semesters that have normal students, with "n without a group" / "All in groups"
 *   right  the chosen major + semester: search, tabs "Needs a group" · 5CS1 · 5CS2, the students, and per row
 *          "Put in group ▾" / "Move ▾"; ticking rows shows a bar to put / move them all at once
 * The choice is in the URL (?major=CS&semester=5&tab=5CS1). ?group=7CS1 (the Templates page's "Students" link)
 * opens that group's tab. ?student=<id or student ID> (All students / a student's "Assign group") opens THAT student:
 * their major + semester, their tab, the page they are on, their row ticked and scrolled into view; an unknown
 * student shows a message (no other student is picked). The old ?search=<student ID> links work the same way.
 */

const NEEDS = 'none'; // the "Needs a group" tab
const PAGE_SIZE = 20;
const MAJORS = [
  { id: 'CS', name: 'Computer Science' },
  { id: 'DMET', name: 'Digital Media' },
];
const plural = (n, word) => `${n} ${word}${n === 1 ? '' : 's'}`;

/** Skeleton of the real layout: the majors and semesters on the left, the chosen one (title, tabs, rows) on the right. */
function GroupsSkeleton() {
  return (
    <div className="m08-sg" role="status" aria-busy="true" aria-label="Loading">
      <nav className="m08-sg-side" aria-hidden="true">
        <div className="m08-sg-list">
          {[3, 4].map((n, i) => (
            <section key={i} className="m08-sg-sec">
              <Skeleton width={150} height={16} />
              <div className="ot-col">
                {Array.from({ length: n }, (_, j) => (
                  <Skeleton key={j} width="100%" height={52} />
                ))}
              </div>
            </section>
          ))}
        </div>
      </nav>
      <section className="m08-sg-main" aria-hidden="true">
        <div className="m08-sg-head">
          <Skeleton width={200} height={24} />
          <Skeleton width={260} height={40} radius="var(--radius-pill)" />
        </div>
        <div className="ot-row">
          {[0, 1, 2].map((i) => (
            <Skeleton key={i} width={96} height={32} />
          ))}
        </div>
        <div className="ot-col">
          {Array.from({ length: 6 }, (_, i) => (
            <Skeleton key={i} width="100%" height={60} />
          ))}
        </div>
      </section>
    </div>
  );
}

export default function StudentGroupsPage() {
  const toast = useToast();
  const [params, setParams] = useSearchParams();
  // The first view: the first page of students and the published templates, together. Further pages of students (only when
  // there are more than 100) fill in behind it; until they are here the counts on the left are skeletons.
  const view = useApi(
    () =>
      parallel({
        students: () => fetchGroupStudents('page=1&limit=100'),
        templates: () => fetchTemplates({ status: 'published', limit: 100 }),
      }),
    []
  );
  const [more, setMore] = useState({ of: null, items: [] });
  useEffect(() => {
    const d = view.data;
    const pages = d ? Math.ceil(d.students.total / 100) : 0;
    if (pages <= 1) return undefined;
    let alive = true;
    Promise.all(Array.from({ length: pages - 1 }, (_, i) => fetchGroupStudents(`page=${i + 2}&limit=100`)))
      .then((rs) => alive && setMore({ of: d, items: rs.flatMap((r) => r.items) }))
      .catch(() => alive && setMore({ of: d, items: [] }));
    return () => {
      alive = false;
    };
  }, [view.data]);
  const complete = !view.data || Math.ceil(view.data.students.total / 100) <= 1 || more.of === view.data;
  const [assigned, setAssigned] = useState({}); // student id -> study group, for the students moved on this page (no reload)
  const students = useMemo(() => {
    const base = view.data ? [...view.data.students.items, ...(more.of === view.data ? more.items : [])] : [];
    return base.map((s) => (assigned[s._id] ? { ...s, currentGroup: assigned[s._id] } : s));
  }, [view.data, more, assigned]);
  const templates = view.data?.templates.items ?? []; // published templates of the term = the study groups
  const term = view.data?.students.term ?? null;
  const loading = !view.ready;
  const error = '';
  const [search, setSearch] = useState('');
  const [page, setPage] = useState(1);
  const [picked, setPicked] = useState(() => new Set()); // student ids ticked on this tab
  const [saving, setSaving] = useState(null); // what is being saved: 'bar:<groupId>' or 'row:<studentId>'
  const [assignError, setAssignError] = useState('');
  const [focusId, setFocusId] = useState(null); // the student asked for in the URL (?student=)
  const [notFound, setNotFound] = useState(''); // ?student= matched nobody

  // each study group's free seats (its template detail has every group's remaining seats): fetched when a group menu is first
  // opened, only for this major + semester's groups, together; until they are here the menu shows a skeleton where the note goes
  const [seatsLeft, setSeatsLeft] = useState({});
  const [seatsLoading, setSeatsLoading] = useState(false);
  const seatsAsked = useRef(new Set());
  const loadSeats = (list) => {
    const todo = list.filter((t) => !seatsAsked.current.has(t._id));
    if (!todo.length) return;
    todo.forEach((t) => seatsAsked.current.add(t._id));
    setSeatsLoading(true);
    Promise.all(
      todo.map((t) =>
        fetchTemplate(t._id)
          .then((d) => {
            const groups = (d.entries ?? []).flatMap((e) => [e.lectureGroup, e.tutorialGroup, e.labGroup]).filter(Boolean);
            return [t._id, groups.length ? Math.min(...groups.map((g) => g.remainingCapacity)) : undefined];
          })
          .catch(() => [t._id, undefined])
      )
    )
      .then((pairs) => setSeatsLeft((cur) => ({ ...cur, ...Object.fromEntries(pairs) })))
      .finally(() => setSeatsLoading(false));
  };

  // ---------------------------------------------------------------- the left list (counts on the client)
  const sections = useMemo(
    () =>
      MAJORS.map((m) => {
        const ofMajor = students.filter((s) => s.major === m.id);
        const semesters = [...new Set(ofMajor.map((s) => s.semester))].sort((a, b) => a - b);
        return {
          ...m,
          rows: semesters.map((sem) => {
            const list = ofMajor.filter((s) => s.semester === sem);
            return { major: m.id, semester: String(sem), total: list.length, without: list.filter((s) => !s.currentGroup).length };
          }),
        };
      }).filter((sec) => sec.rows.length > 0),
    [students]
  );
  const allRows = sections.flatMap((sec) => sec.rows);
  const stillNeed = students.filter((s) => !s.currentGroup).length;

  // ?group=7CS1 (from the Templates page) -> ?major=CS&semester=7&tab=7CS1
  const fromGroup = parseStudyGroup(params.get('group'));
  useEffect(() => {
    if (!fromGroup) return;
    const label = params.get('group');
    setParams({ major: fromGroup.major, semester: fromGroup.semester, tab: label }, { replace: true });
  }, [fromGroup, params, setParams]);

  // The chosen major + semester: the URL's, else the first one with students without a group, else the first one
  const urlRow = allRows.find((r) => r.major === params.get('major') && r.semester === params.get('semester'));
  const current = urlRow ?? allRows.find((r) => r.without > 0) ?? allRows[0] ?? null;
  const major = current?.major ?? params.get('major');
  const semester = current?.semester ?? params.get('semester');

  const groups = useMemo(
    () => templates.filter((t) => t.major === major && String(t.semester) === semester).sort((a, b) => a.groupNumber - b.groupNumber),
    [templates, major, semester]
  );
  const here = useMemo(() => students.filter((s) => s.major === major && String(s.semester) === semester), [students, major, semester]);
  const countIn = (label) => here.filter((s) => s.currentGroup === label).length;
  const needing = here.filter((s) => !s.currentGroup);

  // The tab: the URL's, else "Needs a group" when it has students, else the first group
  const urlTab = params.get('tab');
  const tab = urlTab === NEEDS || groups.some((g) => g.studyGroup === urlTab) ? urlTab : needing.length > 0 || groups.length === 0 ? NEEDS : groups[0].studyGroup;

  const setUrl = useCallback(
    (changes) =>
      setParams(
        (prev) => {
          const next = new URLSearchParams(prev);
          next.delete('group');
          // a choice made here replaces the student the page was opened on
          next.delete('student');
          next.delete('search');
          Object.entries(changes).forEach(([k, v]) => (v == null ? next.delete(k) : next.set(k, v)));
          return next;
        },
        { replace: true }
      ),
    [setParams]
  );

  // A new major + semester, tab or search starts on page 1 with nothing ticked
  const scope = `${major}|${semester}|${tab}|${search}`;
  const lastScope = useRef(scope);
  useEffect(() => {
    if (lastScope.current === scope) return;
    lastScope.current = scope;
    setPage(1);
    setPicked(new Set());
    setAssignError('');
  }, [scope]);

  // ?student= (or the old ?search=<student ID>): open that student's major + semester + tab
  const wanted = params.get('student') ?? params.get('search');
  useEffect(() => {
    if (!wanted || loading || error) return;
    const st = students.find((x) => x._id === wanted || x.studentId === wanted);
    if (!st) {
      setNotFound(wanted);
      setFocusId(null);
      return;
    }
    setNotFound('');
    setFocusId(st._id);
    const want = { major: st.major, semester: String(st.semester), tab: st.currentGroup ?? NEEDS };
    if (params.get('major') !== want.major || params.get('semester') !== want.semester || params.get('tab') !== want.tab) {
      // replace: Back still goes to the page the user came from
      setParams({ ...want, student: st._id }, { replace: true });
    }
  }, [wanted, loading, error, students, params, setParams]);

  const chooseRow = (r) => {
    setSearch('');
    setNotFound('');
    setUrl({ major: r.major, semester: r.semester, tab: null });
  };

  // ---------------------------------------------------------------- the table
  const q = search.trim().toLowerCase();
  const onTab = here.filter((s) => (tab === NEEDS ? !s.currentGroup : s.currentGroup === tab));
  const matching = q ? onTab.filter((s) => [s.fullName, s.studentId, s.email].some((v) => v?.toLowerCase().includes(q))) : onTab;
  const pageRows = matching.slice((page - 1) * PAGE_SIZE, page * PAGE_SIZE);

  // the student asked for: their page, their row ticked (the bar offers "Put them in a group"), scrolled into view
  const focusDone = useRef(null);
  useEffect(() => {
    if (!focusId || focusDone.current === focusId) return;
    const i = matching.findIndex((st) => st._id === focusId);
    if (i < 0) return;
    focusDone.current = focusId;
    setPage(Math.floor(i / PAGE_SIZE) + 1);
    setPicked(new Set([focusId]));
    window.requestAnimationFrame(() => document.querySelector('.m08-sg-table tr.is-target')?.scrollIntoView({ block: 'center' }));
  }, [focusId, matching]);
  const allPicked = pageRows.length > 0 && pageRows.every((s) => picked.has(s._id));
  const togglePage = () =>
    setPicked((cur) => {
      const next = new Set(cur);
      pageRows.forEach((s) => (allPicked ? next.delete(s._id) : next.add(s._id)));
      return next;
    });
  const toggle = (id) =>
    setPicked((cur) => {
      const next = new Set(cur);
      if (next.has(id)) next.delete(id);
      else next.add(id);
      return next;
    });

  // a study group's free seats = the fewest seats left in any of its groups (template details); "Full" disables it,
  // and a group with fewer seats than the students being moved is disabled too ("Only 2 seats")
  const groupOption = (g, needed = 1) => {
    const seats = seatsLeft[g._id];
    const tooSmall = seats !== undefined && seats < needed;
    return {
      id: g._id,
      label: `${g.studyGroup} · ${plural(countIn(g.studyGroup), 'student')}`,
      disabled: tooSmall,
      note: seats === undefined && seatsLoading ? <Skeleton width={56} height={12} /> : !tooSmall ? null : seats <= 0 ? 'Full' : `Only ${plural(seats, 'seat')}`,
    };
  };

  // ---------------------------------------------------------------- assign (req 30, the same call as before)
  const assign = async (group, ids, key) => {
    setSaving(key);
    setAssignError('');
    try {
      await assignStudents(group._id, ids);
      const moved = students.filter((s) => ids.includes(s._id));
      const isMove = moved.some((s) => s.currentGroup);
      toast(
        moved.length === 1
          ? `${moved[0].fullName} ${isMove ? 'moved to' : 'put in'} ${group.studyGroup}`
          : `${plural(moved.length, 'student')} ${isMove ? 'moved to' : 'put in'} ${group.studyGroup}`
      );
      // counts, pills and rows follow from the students' new group: no reload. The tab stays where it is (an
      // emptied "Needs a group" tab shows its "everyone has a group" message instead of jumping away).
      if (!params.get('tab')) setUrl({ tab });
      setAssigned((cur) => ({ ...cur, ...Object.fromEntries(ids.map((id) => [id, group.studyGroup])) }));
      setPicked(new Set());
    } catch (err) {
      setAssignError(errorMessage(err)); // e.g. a group is full: nobody moved, the selection stays
    } finally {
      setSaving(null);
    }
  };

  // ---------------------------------------------------------------- render
  const termAside = term?.name ? <span className="m08-sg-term">{term.name}</span> : null;
  const header = (
    <>
      <PageHeader title="Study Groups" actions={termAside} />
      <FlowSteps steps={NORMAL_FLOW} current={1} label="Normal students' scheduling steps" />
    </>
  );

  const label = `${major} · semester ${semester}`;
  const isNeeds = tab === NEEDS;
  const busy = saving !== null;
  const rowLabel = (r) => `${r.major} · semester ${r.semester} · ${r.without ? `${r.without} without a group` : 'all in groups'}`;

  const tabs = [
    {
      id: NEEDS,
      label: (
        <span className="m08-sg-tab">
          Needs a Group
          <span className="m08-sg-pill is-warning">{needing.length}</span>
        </span>
      ),
    },
    ...groups.map((g) => ({ id: g.studyGroup, label: g.studyGroup, count: countIn(g.studyGroup) })),
  ];

  let empty;
  if (q) {
    empty = (
      <EmptyState
        icon="search"
        title={`No students match '${search.trim()}'`}
        description={`Try another name or ID in ${label}.`}
        action={
          <Button size="sm" onClick={() => setSearch('')}>
            Clear search
          </Button>
        }
      />
    );
  } else if (isNeeds) {
    empty = (
      <div className="m08-sg-ok">
        <EmptyState icon="checkCircle" title={`Everyone in ${major} semester ${semester} has a group`} description="New students show here when they need one." />
      </div>
    );
  } else {
    empty = <EmptyState icon="users" title={`No students in ${tab} yet`} description="Put students in this group from the Needs a group tab." />;
  }

  const pickedHere = [...picked];
  return (
    <>
      {header}

      {notFound && (
        <Alert tone="warning" title="Student not found">
          {`No normal student this term matches "${notFound}". Advising students get their groups in Advising scheduling; pick a major and semester to continue.`}
        </Alert>
      )}

      <PageState request={view} skeleton={<GroupsSkeleton />} errorTitle="Could not load the students">
      {() =>
      allRows.length === 0 ? (
        <div className="m08-sg m08-sg--empty">
          <EmptyState icon="users" title="No normal students this term" description="Normal students appear here once they are enrolled for the current term." />
        </div>
      ) : (
      <div className="m08-sg">
        {/* ---- left: majors and semesters ---- */}
        <nav className="m08-sg-side" aria-label="Majors and semesters">
          {(
            <>
              <div className="m08-sg-phone">
                <Select
                  label="Major and semester"
                  options={allRows.map((r) => ({ value: `${r.major}|${r.semester}`, label: rowLabel(r) }))}
                  value={`${major}|${semester}`}
                  onChange={(v) => chooseRow(allRows.find((r) => `${r.major}|${r.semester}` === v))}
                />
              </div>
              <div className="m08-sg-list">
                {sections.map((sec) => (
                  <section key={sec.id} className="m08-sg-sec" aria-label={sec.name}>
                    <h2 className="m08-sg-sec__title">
                      {sec.name}
                      <span className="m08-sg-sec__code">{sec.id}</span>
                    </h2>
                    <ul>
                      {sec.rows.map((r) => {
                        const on = r.major === major && r.semester === semester;
                        return (
                          <li key={r.semester}>
                            <button type="button" className={`m08-sg-row${on ? ' is-on' : ''}`} aria-current={on ? 'true' : undefined} onClick={() => chooseRow(r)}>
                              <span className="m08-sg-row__text">
                                <span className="m08-sg-row__name">{`Semester ${r.semester}`}</span>
                                <span className="m08-sg-row__sub">{plural(r.total, 'student')}</span>
                              </span>
                              {!complete ? (
                                <Skeleton width={110} height={22} radius="var(--radius-pill)" />
                              ) : r.without > 0 ? (
                                <span className="m08-sg-pill is-warning">{`${r.without} without a group`}</span>
                              ) : (
                                <span className="m08-sg-all">
                                  <Icon name="check" size={13} />
                                  All in groups
                                </span>
                              )}
                            </button>
                          </li>
                        );
                      })}
                    </ul>
                  </section>
                ))}
                <p className="m08-sg-side__foot">{complete ? `${stillNeed} of ${students.length} students still need a group` : <Skeleton width={200} height={12} />}</p>
              </div>
            </>
          )}
        </nav>

        {/* ---- right: the chosen major + semester ---- */}
        <section className="m08-sg-main" aria-label={label}>
          {groups.length === 0 ? (
            <>
              <div className="m08-sg-head">
                <div>
                  <h2 className="m08-sg-title">{label}</h2>
                  <p className="m08-sg-sub">{`${plural(here.length, 'student')} · no study groups yet`}</p>
                </div>
              </div>
              <EmptyState
                icon="grid"
                title={`No study groups for ${major} semester ${semester} yet`}
                description="Study groups come from templates. Create one first."
                action={
                  <Button variant="primary" icon="plus" as={Link} to={`/templates/new?${new URLSearchParams({ ...(term?._id ? { term: term._id } : {}), major, semester })}`}>
                    Create a template
                  </Button>
                }
              />
            </>
          ) : (
            <>
              <div className="m08-sg-head">
                <div className="m08-sg-head__text">
                  <h2 className="m08-sg-title">{label}</h2>
                </div>
                <div className="m08-sg-search">
                  <SearchBar value={search} onSearch={setSearch} placeholder="Search Name or ID" label="Search students by name or student ID" shortcut={false} />
                </div>
              </div>

              <div className="m08-sg-tabs">
                <Tabs
                  tabs={tabs}
                  value={tab}
                  onChange={(id) => {
                    setNotFound('');
                    setUrl({ tab: id });
                  }}
                  label={`Study groups of ${label}`}
                />
              </div>

              {assignError && (
                <Alert tone="danger" title="Not saved">
                  {assignError}
                </Alert>
              )}

              {picked.size > 0 && (
                <div className="m08-sg-bar" role="region" aria-label="Selected students">
                  <span className="m08-sg-bar__count">
                    <strong>{`${picked.size} selected`}</strong>
                  </span>
                  {/* ONE dropdown, the same as a row's "Put in group" (it scrolls with many groups) */}
                  <GroupMenu
                    label={isNeeds ? 'Put them in a group' : 'Move them to a group'}
                    ariaLabel={`${isNeeds ? 'Put them in a group' : 'Move them to a group'}: ${plural(picked.size, 'student')}`}
                    groups={groups.filter((g) => g.studyGroup !== tab).map((g) => groupOption(g, pickedHere.length))}
                    disabled={busy}
                    loading={saving === 'bar'}
                    onOpen={() => loadSeats(groups)}
                    onPick={(id) => assign(groups.find((g) => g._id === id), pickedHere, 'bar')}
                  />
                  <button type="button" className="m08-sg-bar__clear" onClick={() => setPicked(new Set())} disabled={busy}>
                    Clear
                  </button>
                </div>
              )}

              <div className="m08-sg-table">
                <DataTable
                  caption={`${label}: ${isNeeds ? 'students without a group' : `students in ${tab}`}`}
                  rows={pageRows}
                  roomy
                  rowClassName={(s) => [picked.has(s._id) && 'is-picked', s._id === focusId && 'is-target'].filter(Boolean).join(' ') || undefined}
                  columns={[
                    {
                      key: 'pick',
                      width: 40,
                      header: <Checkbox aria-label="Select every student on this tab" checked={allPicked} onChange={togglePage} disabled={pageRows.length === 0} />,
                      render: (s) => <Checkbox aria-label={`Select ${s.fullName}`} checked={picked.has(s._id)} onChange={() => toggle(s._id)} />,
                    },
                    {
                      key: 'name',
                      header: 'Student',
                      render: (s) => (
                        <span className="m08-sg-who">
                          <Avatar name={s.fullName} size={36} />
                          <span className="m08-sg-who__text">
                            <span className="m08-sg-who__name" title={s.fullName}>
                              {s.fullName}
                            </span>
                            <span className="m08-sg-who__mail" title={s.email}>
                              {s.email}
                            </span>
                          </span>
                        </span>
                      ),
                    },
                    { key: 'studentId', header: 'ID', render: (s) => <span className="ot-mono">{s.studentId}</span> },
                    {
                      key: 'action',
                      header: <span className="ot-sr-only">Action</span>,
                      align: 'right',
                      render: (s) => (
                        <GroupMenu
                          label={isNeeds ? 'Put in group' : 'Move'}
                          ariaLabel={`${isNeeds ? 'Put in group' : 'Move'}: ${s.fullName}`}
                          groups={groups.filter((g) => g.studyGroup !== s.currentGroup).map(groupOption)}
                          disabled={busy}
                          loading={saving === `row:${s._id}`}
                          onOpen={() => loadSeats(groups)}
                          onPick={(id) => assign(groups.find((g) => g._id === id), [s._id], `row:${s._id}`)}
                        />
                      ),
                    },
                  ]}
                  empty={empty}
                />
              </div>

              {matching.length > PAGE_SIZE && <Pagination page={page} total={matching.length} pageSize={PAGE_SIZE} onChange={setPage} />}

              <p className="m08-sg-note">Each student follows their group&apos;s timetable. Moving a student moves their seats with them.</p>
            </>
          )}
        </section>
      </div>
      )
      }
      </PageState>
    </>
  );
}
