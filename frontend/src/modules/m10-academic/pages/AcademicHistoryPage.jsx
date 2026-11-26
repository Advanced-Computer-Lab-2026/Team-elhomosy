import { useCallback, useState } from 'react';
import { PageHeader } from '../../../components/ui';
import { useAuth } from '../../../context/AuthContext';
import AcademicHistoryView from '../components/AcademicHistoryView';
import RecordStrip from '../components/RecordAside';
import '../academic-record.css';

/**
 * MODULE 10, reqs 54-56: the advising student's own academic record on ONE page (/transcript redirects here).
 * Same structure as My extra hours: the shared PageHeader holds the title; one white card below it fills the content
 * area. In the card:
 *   Summary strip  (req 54) Cumulative GPA · Standing · Completed hours · Semester · Major · Advisor, and the GPA per
 *                  term as a compact line ("See all terms" opens the full chart).
 *   Tabs           the staff page's own view (AcademicHistoryView) without staff mode: Transcript (the term dropdown,
 *                  grades, total + term GPA and the transcript PDF, req 56) · Current · Remaining (req 54); no
 *                  Mandatory candidates or Graduation plan tab (staff only). ?tab= and ?selected= live in the URL.
 * Everything comes from the student's own endpoints (studentId="me": /academic/me/history and /academic/me/transcript),
 * loaded ONCE by AcademicHistoryView; the strip uses the record it hands back through onLoaded.
 */
export default function AcademicHistoryPage() {
  const { user } = useAuth();
  const [record, setRecord] = useState(null);
  const onLoaded = useCallback((_history, loaded) => setRecord(loaded), []);

  return (
    <>
      <PageHeader title="Academic history" />
      <div className="m10-x-sheet m10-x-page">
        {record ? (
          <RecordStrip student={record.history.student} standing={user?.student?.academicStanding} sections={record.sections} current={record.current} />
        ) : (
          <p className="m10-x-muted m10-x-strip m10-x-strip--loading">Loading your record…</p>
        )}
        {/* 6 Remaining rows per page (staff: 9), so one page and the pagination fit a 1440 x 900 window */}
        <AcademicHistoryView studentId="me" onLoaded={onLoaded} remainingPageSize={6} />
      </div>
    </>
  );
}
