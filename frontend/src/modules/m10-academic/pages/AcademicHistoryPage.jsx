import { useSearchParams } from 'react-router-dom';
import { Alert, Card, PageHeader, Spinner } from '../../../components/ui';
import { useAuth } from '../../../context/AuthContext';
import useStudentRecord from '../useStudentRecord';
import RecordAside, { GpaHeadline } from '../components/RecordAside';
import SemesterCards from '../components/SemesterCards';
import AllCoursesTable from '../components/AllCoursesTable';
import { MandatorySubjects, RemainingCourses } from '../components/StillToTake';
import '../academic-record.css';

/**
 * MODULE 10, reqs 54-56: the advising student's own academic record on ONE page (/transcript redirects here).
 * Card top row: the title, and the cumulative GPA with the standing on the right (the shared header keeps only the bell).
 * Left: four tabs: Terms (one term at a time, with its transcript PDF, req 56) · All courses (searchable table) ·
 * Mandatory subjects (courses to retake, with their count) · Remaining (curriculum courses still to take).
 * Right: GPA per term as a small line (full chart in a dialog) and the student's record (hours, semester, major, advisor).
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

  const standing = user?.student?.academicStanding;
  // Loading / error: the normal header. Loaded: the title and the GPA move into the card's top row, so the shared
  // header only keeps the bell (its h1 stays for screen readers, visually hidden by .m10-x-pagehead).
  const header = <PageHeader title="Academic history" />;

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
      <PageHeader title="Academic history" className="m10-x-pagehead" />
      <div className="m10-x-sheet">
        <div className="m10-x-sheethead">
          <span className="m10-x-sheethead__title" aria-hidden="true">
            Academic history
          </span>
          <GpaHeadline gpa={history.student.gpa} standing={standing} />
        </div>
        <div className="m10-x-sheetbody">
        <div className="m10-x-main">
          <div className="m10-x-tabs" role="tablist" aria-label="Academic history">
            {TABS.map((t) => (
              <button
                key={t.value}
                type="button"
                role="tab"
                id={`m10-tab-${t.value}`}
                aria-selected={view === t.value}
                aria-controls={`m10-panel-${t.value}`}
                className="m10-x-tabs__tab"
                onClick={() => setParam('view', t.value, 'terms')}
              >
                {t.label}
                {t.value === 'mandatory' && mustRetake.size > 0 && (
                  <span className="m10-x-tabs__count" aria-label={`${mustRetake.size} to retake`}>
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
              <section className="m10-x-sec" aria-labelledby="m10-all-title">
                <div className="m10-x-sec__head">
                  <h2 id="m10-all-title">Every course you have taken</h2>
                  <p>All terms, newest first.</p>
                </div>
                <AllCoursesTable rows={rows} />
              </section>
            )}
            {view === 'mandatory' && <MandatorySubjects mustRetake={mustRetake} />}
            {view === 'left' && <RemainingCourses remaining={history.remaining} mustRetake={mustRetake} />}
          </div>
        </div>

        <RecordAside student={history.student} sections={sections} current={current} />
        </div>
      </div>
    </>
  );
}
