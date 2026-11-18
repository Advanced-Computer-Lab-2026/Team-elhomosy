import { useSearchParams } from 'react-router-dom';
import { Alert, Card, PageHeader, Spinner } from '../../../components/ui';
import { useAuth } from '../../../context/AuthContext';
import useStudentRecord from '../useStudentRecord';
import RecordSummary from '../components/RecordSummary';
import SemesterCards from '../components/SemesterCards';
import AllCoursesTable from '../components/AllCoursesTable';
import { MandatorySubjects, RemainingCourses } from '../components/StillToTake';
import '../academic-record.css';

/**
 * MODULE 10, reqs 54-56: the advising student's own academic record on ONE page (/transcript redirects here).
 * Top to bottom: the hero card (cumulative GPA, standing, hours / semester / major, advisor, GPA per term), then three
 * tabs: Terms (one term at a time, with its transcript PDF, req 56) · All courses (searchable table) · Mandatory
 * subjects (courses to retake, with their count) · Remaining (curriculum courses still to take).
 * The tab (?view=terms|all|mandatory|left) and the selected term (?selected=; not ?term=, which is the All courses table's Term filter) live in the URL, so refresh and Back keep them.
 * Staff keep their own view (StudentAcademicHistoryPage -> AcademicHistoryView), which this page doesn't use.
 */

const TABS = [
  { value: 'terms', label: 'Terms' },
  { value: 'all', label: 'All courses' },
  { value: 'mandatory', label: 'Mandatory subjects' },
  { value: 'left', label: 'Remaining' },
];

export default function AcademicHistoryPage() {
  const { user } = useAuth();
  const record = useStudentRecord('me');
  const [params, setParams] = useSearchParams();

  const view = TABS.some((t) => t.value === params.get('view')) ? params.get('view') : 'terms';
  const setParam = (key, value, fallback) =>
    setParams(
      (prev) => {
        const next = new URLSearchParams(prev);
        if (value && value !== fallback) next.set(key, value);
        else next.delete(key);
        return next;
      },
      { replace: true }
    );

  const header = <PageHeader title="Academic history" subtitle="Your grades term by term, your transcript and the courses you still have to take." />;

  if (record.loading) {
    return (
      <>
        {header}
        <Card>
          <Spinner />
        </Card>
      </>
    );
  }
  if (record.error) {
    return (
      <>
        {header}
        <Alert tone="danger" title="Could not load your academic history">
          {record.error}
        </Alert>
      </>
    );
  }

  const { history, transcripts, sections, current, rows, mustRetake } = record;

  return (
    <>
      {header}
      <div className="m10-hist">
        <RecordSummary student={history.student} standing={user?.student?.academicStanding} sections={sections} current={current} />

        <div className="m10-hist-tabs" role="tablist" aria-label="Academic history">
          {TABS.map((t) => (
            <button
              key={t.value}
              type="button"
              role="tab"
              id={`m10-tab-${t.value}`}
              aria-selected={view === t.value}
              aria-controls={`m10-panel-${t.value}`}
              className="m10-hist-tabs__tab"
              onClick={() => setParam('view', t.value, 'terms')}
            >
              {t.label}
              {t.value === 'mandatory' && mustRetake.size > 0 && (
                <span className="m10-hist-tabs__count" aria-label={`${mustRetake.size} to retake`}>
                  {mustRetake.size}
                </span>
              )}
            </button>
          ))}
        </div>

        <div role="tabpanel" id={`m10-panel-${view}`} aria-labelledby={`m10-tab-${view}`}>
          {view === 'terms' && (
            <SemesterCards
              sections={sections}
              current={current}
              mustRetake={mustRetake}
              transcripts={transcripts}
              value={params.get('selected')}
              onChange={(id) => setParam('selected', id)}
            />
          )}
          {view === 'all' && (
            <section className="m10-hist-card" aria-label="All courses">
              <AllCoursesTable rows={rows} />
            </section>
          )}
          {view === 'mandatory' && <MandatorySubjects mustRetake={mustRetake} />}
          {view === 'left' && <RemainingCourses remaining={history.remaining} mustRetake={mustRetake} />}
        </div>
      </div>
    </>
  );
}
