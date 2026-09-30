import { useEffect, useState } from 'react';
import { useSearchParams } from 'react-router-dom';
import { Tabs, Alert, Spinner, Card } from '../../../components/ui';
import { errorMessage } from '../../../api/client';
import { fetchHistory } from '../api';
import SummaryCard from './SummaryCard';
import CompletedCourses from './CompletedCourses';
import CurrentCourses from './CurrentCourses';
import RemainingCourses from './RemainingCourses';
import TranscriptPanel from './TranscriptPanel';

/**
 * MODULE 10: the body shared by the student page and the staff page.
 *   <AcademicHistoryView studentId="me" />                             advising student
 *   <AcademicHistoryView studentId={id} staff onLoaded={setStudent} /> advisor / coordinator
 * onLoaded (optional, should be stable, e.g. a useState setter) receives the loaded history.
 * The open tab is kept in the URL (?tab=), so a refresh keeps it and other query params survive.
 */

const TAB_IDS = ['completed', 'current', 'remaining', 'transcript'];

export default function AcademicHistoryView({ studentId, staff = false, onLoaded }) {
  const [history, setHistory] = useState(null);
  const [loading, setLoading] = useState(true);
  const [error, setError] = useState('');
  const [searchParams, setSearchParams] = useSearchParams();

  useEffect(() => {
    let cancelled = false; // ignore an old answer that arrives after a newer request
    setLoading(true);
    setError('');
    fetchHistory(studentId)
      .then((data) => {
        if (cancelled) return;
        setHistory(data);
        onLoaded?.(data);
      })
      .catch((err) => {
        if (!cancelled) setError(errorMessage(err));
      })
      .finally(() => {
        if (!cancelled) setLoading(false);
      });
    return () => {
      cancelled = true;
    };
  }, [studentId, onLoaded]);

  const tabParam = searchParams.get('tab');
  const tab = TAB_IDS.includes(tabParam) ? tabParam : TAB_IDS[0];
  const setTab = (id) =>
    setSearchParams(
      (prev) => {
        const next = new URLSearchParams(prev);
        next.set('tab', id);
        return next;
      },
      { replace: true }
    );

  if (loading) {
    return (
      <Card>
        <Spinner />
      </Card>
    );
  }
  if (error) return <Alert tone="danger">{error}</Alert>;
  if (!history) return null;

  const { student, completed, current, remaining, transcriptYears } = history;
  const tabs = [
    { id: 'completed', label: 'Completed', icon: 'checkCircle', count: completed.length },
    { id: 'current', label: 'Current', icon: 'clock', count: current.length },
    { id: 'remaining', label: 'Remaining', icon: 'book', count: remaining.declared ? remaining.items.length : undefined },
    { id: 'transcript', label: 'Transcript', icon: 'file' },
  ];

  return (
    <div className="ot-col">
      <SummaryCard student={student} />
      <Tabs label="Academic history sections" tabs={tabs} value={tab} onChange={setTab} />
      {tab === 'completed' && <CompletedCourses rows={completed} />}
      {tab === 'current' && <CurrentCourses rows={current} />}
      {tab === 'remaining' && <RemainingCourses remaining={remaining} />}
      {tab === 'transcript' && <TranscriptPanel studentId={studentId} years={transcriptYears} />}
    </div>
  );
}
