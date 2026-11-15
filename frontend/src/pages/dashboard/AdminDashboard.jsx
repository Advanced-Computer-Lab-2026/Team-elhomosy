import { Link } from 'react-router-dom';
import { Stat, Button, Badge, EmptyState, Icon, Section } from '../../components/ui';
import api from '../../api/client';
import useLoad from './useLoad';
import { CardState, DashboardHeader, TermCard } from './widgets';

const groupText = (g = {}) =>
  [g.lecture && `${g.lecture} L`, g.tutorial && `${g.tutorial} T`, g.lab && `${g.lab} Lab`].filter(Boolean).join(' · ') || 'No groups yet';

/** Administrator: catalogue and offering health for the current term, plus the term's dates. */
export default function AdminDashboard({ user }) {
  const courses = useLoad(() => api.get('/catalogue/courses', { params: { limit: 1 } }).then((r) => r.data), []);
  const published = useLoad(() => api.get('/offerings', { params: { status: 'published', limit: 1 } }).then((r) => r.data), []);
  const drafts = useLoad(() => api.get('/offerings', { params: { status: 'draft', limit: 6 } }).then((r) => r.data), []);
  const students = useLoad(() => api.get('/students', { params: { limit: 1 } }).then((r) => r.data), []);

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

      <div className="dash-row">
          <Section title="Draft offerings to publish" action={
                draftItems.length > 0 && (
                  <Button as={Link} to="/offerings" size="sm" icon="layers">
                    Review offerings
                  </Button>
                )
              }>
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
                    <Link to="/offerings" className="dash-meta dash-more">
                      +{drafts.data.total - draftItems.length} more drafts
                    </Link>
                  )}
                </div>
              )}
            </CardState>
          </Section>
          <TermCard show={['teaching', 'advising', 'swap']} />
      </div>
    </>
  );
}
