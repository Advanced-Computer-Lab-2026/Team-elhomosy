import { useState } from 'react';
import { useSearchParams } from 'react-router-dom';
import { Alert, Button, Card, PageHeader, SegmentedControl, Spinner } from '../../../components/ui';
import { useAuth } from '../../../context/AuthContext';
import useStudentRecord from '../useStudentRecord';
import RecordSummary from '../components/RecordSummary';
import SemesterCards from '../components/SemesterCards';
import AllCoursesTable from '../components/AllCoursesTable';
import StillToTake from '../components/StillToTake';
import TranscriptDownloadModal from '../components/TranscriptDownloadModal';
import '../academic-record.css';

/**
 * MODULE 10, reqs 54-56: the advising student's own academic record on ONE page (the Transcript page is merged in;
 * /transcript redirects here). Top to bottom: summary + GPA per term, then "By semester" (one card per transcript
 * section, the in-progress term on top) or "All courses" (searchable, filterable table), then "Still to take".
 * The header button downloads one academic year's transcript PDF (req 56).
 * Staff keep their own view (StudentAcademicHistoryPage -> AcademicHistoryView), which this page doesn't use.
 * The advising reason, allowance and bachelor-project eligibility (req 59) are for staff only, so they are not shown.
 */

const VIEWS = [
  { value: 'semester', label: 'By semester' },
  { value: 'all', label: 'All courses' },
];

export default function AcademicHistoryPage() {
  const { user } = useAuth();
  const record = useStudentRecord('me');
  const [params, setParams] = useSearchParams();
  const [downloadOpen, setDownloadOpen] = useState(false);

  const view = params.get('view') === 'all' ? 'all' : 'semester';
  const setView = (v) =>
    setParams(
      (prev) => {
        const next = new URLSearchParams(prev);
        if (v === 'all') next.set('view', 'all');
        else next.delete('view');
        return next;
      },
      { replace: true }
    );

  const years = record.history?.transcriptYears ?? [];
  const header = (
    <PageHeader
      title="Academic history"
      subtitle="Your grades term by term, your transcript and the courses you still have to take."
      actions={
        <Button variant="primary" icon="download" disabled={record.loading || years.length === 0} onClick={() => setDownloadOpen(true)}>
          Download transcript PDF
        </Button>
      }
    />
  );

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
      <div className="ot-col" style={{ gap: 'var(--space-4)' }}>
        <RecordSummary student={history.student} standing={user?.student?.academicStanding} sections={sections} />

        <div className="ot-row" style={{ justifyContent: 'space-between' }}>
          <h2 className="m10-rec-heading">Courses</h2>
          <SegmentedControl label="Courses view" options={VIEWS} value={view} onChange={setView} />
        </div>
        {view === 'semester' ? <SemesterCards sections={sections} current={current} /> : <AllCoursesTable rows={rows} />}

        <StillToTake remaining={history.remaining} mustRetake={mustRetake} />
      </div>

      <TranscriptDownloadModal open={downloadOpen} onClose={() => setDownloadOpen(false)} years={years} transcripts={transcripts} />
    </>
  );
}
