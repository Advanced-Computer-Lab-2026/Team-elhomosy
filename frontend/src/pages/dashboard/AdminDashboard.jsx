import { Link } from 'react-router-dom';
import { Card, CardHeader, Stat, Button, Badge, EmptyState, Icon } from '../../components/ui';
import api from '../../api/client';
import useLoad from './useLoad';
import { CardState, DashboardHeader, TermCard } from './widgets';

const groupText = (g = {}) =>
  [g.lecture && `${g.lecture} L`, g.tutorial && `${g.tutorial} T`, g.lab && `${g.lab} Lab`].filter(Boolean).join(' · ') || 'No groups yet';

/**
 * Administrator Home (journey 18 "Prepare a new term"): a term readiness checklist in the order the work is done
 * (term created -> deadlines set -> courses ready -> offerings published), each open step linking to its fix,
 * then catalogue and offering health and the term's dates.
 */
export default function AdminDashboard({ user }) {
  const courses = useLoad(() => api.get('/catalogue/courses', { params: { limit: 1 } }).then((r) => r.data), []);
  const published = useLoad(() => api.get('/offerings', { params: { status: 'published', limit: 1 } }).then((r) => r.data), []);
  const drafts = useLoad(() => api.get('/offerings', { params: { status: 'draft', limit: 6 } }).then((r) => r.data), []);
  const students = useLoad(() => api.get('/students', { params: { limit: 1 } }).then((r) => r.data), []);
  const current = useLoad(() => api.get('/catalogue/terms/current').then((r) => r.data), []);
  const t = current.data?.term;
  const checklist = [
    { label: 'Term created', done: Boolean(t), hint: t ? `${t.season} ${t.academicYear} is the current term` : 'No term is set as current', to: '/terms' },
    {
      label: 'Deadlines set',
      done: Boolean(current.data?.advisingDeadline && current.data?.swapDeadline),
      hint: 'Advising deadline and normal-student swap deadline',
      to: '/terms',
    },
    { label: 'Courses ready', done: (courses.data?.total ?? 0) > 0, hint: `${courses.data?.total ?? 0} courses in the catalogue`, to: '/courses' },
    {
      label: 'Offerings published',
      done: (published.data?.total ?? 0) > 0 && (drafts.data?.total ?? 0) === 0,
      hint: `${published.data?.total ?? 0} published · ${drafts.data?.total ?? 0} still drafts`,
      to: '/offerings',
    },
  ];
  const checking = current.loading || courses.loading || published.loading || drafts.loading;

  const draftItems = drafts.data?.items ?? [];
  const termName = published.data?.term?.name ?? drafts.data?.term?.name;

  return (
    <>
      <DashboardHeader user={user} roleLabel="Administrator" />

      <div className="dash-stats">
        <Stat label="Courses in the catalogue" value={courses.data?.total ?? '—'} icon="book" />
        <Stat label="Published offerings" value={published.data?.total ?? '—'} icon="checkCircle" hint={termName} />
        <Stat label="Draft offerings" value={drafts.data?.total ?? '—'} icon="pencil" hint="Not visible for scheduling yet" />
        <Stat label="Students" value={students.data?.total ?? '—'} icon="users" />
      </div>

      <Card>
        <CardHeader
          title="Term readiness"
          icon="checkCircle"
          action={!checking && <Badge tone={checklist.every((c) => c.done) ? 'success' : 'warning'}>{`${checklist.filter((c) => c.done).length} of ${checklist.length} ready`}</Badge>}
        />
        <CardState loading={checking} error={current.error}>
          <div className="dash-list">
            {checklist.map((c, i) => (
              <Link key={c.label} to={c.to} className="ot-listitem">
                <span className="ot-listitem__icon">
                  <Icon name={c.done ? 'checkCircle' : 'alert'} size={15} />
                </span>
                <span className="ot-listitem__body">
                  <span className="ot-listitem__title">{`${i + 1}. ${c.label}`}</span>
                  <span className="ot-listitem__sub">{c.hint}</span>
                </span>
                <Badge tone={c.done ? 'success' : 'warning'}>{c.done ? 'Done' : 'To do'}</Badge>
              </Link>
            ))}
          </div>
        </CardState>
      </Card>

      <div className="dash-row">
          <Card>
            <CardHeader
              title="Draft offerings to publish"
              icon="layers"
              action={
                draftItems.length > 0 && (
                  <Button as={Link} to="/offerings" size="sm" icon="layers">
                    Review offerings
                  </Button>
                )
              }
            />
            <CardState loading={drafts.loading} error={drafts.error}>
              {draftItems.length === 0 ? (
                <EmptyState icon="checkCircle" title="Every offering is published" description="Only published offerings can be used for scheduling." />
              ) : (
                <div className="dash-list">
                  {draftItems.map((o) => (
                    <Link key={o._id} to="/offerings" className="ot-listitem">
                      <span className="ot-listitem__icon">
                        <Icon name="book" size={15} />
                      </span>
                      <span className="ot-listitem__body">
                        <span className="ot-listitem__title">
                          {o.course.code} · {o.course.name}
                        </span>
                        <span className="ot-listitem__sub">{groupText(o.groupCounts)}</span>
                      </span>
                      <Badge tone="neutral">Draft</Badge>
                    </Link>
                  ))}
                  {drafts.data.total > draftItems.length && (
                    <span className="dash-meta" style={{ padding: '8px 10px' }}>
                      +{drafts.data.total - draftItems.length} more drafts
                    </span>
                  )}
                </div>
              )}
            </CardState>
          </Card>
          <TermCard show={['teaching', 'advising', 'swap']} />
      </div>
    </>
  );
}
