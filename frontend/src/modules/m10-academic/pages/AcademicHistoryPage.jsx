import { PageHeader } from '../../../components/ui';
import AcademicHistoryView from '../components/AcademicHistoryView';

/**
 * MODULE 10 (reqs 54, 55, 56): the advising student's own academic history and transcripts.
 * The API only ever returns the logged-in student's data here ('me').
 */
export default function AcademicHistoryPage() {
  return (
    <>
      <PageHeader
        title="Academic history"
        req="54 · 55 · 56"
        subtitle="Your completed, current and remaining courses and your yearly transcripts."
      />
      <AcademicHistoryView studentId="me" />
    </>
  );
}
