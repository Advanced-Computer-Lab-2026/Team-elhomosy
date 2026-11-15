import { PageHeader } from "../../../components/ui";
import AcademicHistoryView from "../components/AcademicHistoryView";

/**
 * MODULE 10, req 54: the advising student's academic history (own record only), the History tab of Academics.
 * Completed, current and remaining courses. The transcript and graduation plan are the hub's other tabs.
 * The advising reason, allowance and bachelor-project eligibility (req 59) are for staff only, so they are not shown.
 */
export default function AcademicHistoryPage() {
  return (
    <>
      <PageHeader title="Academic history" subtitle="Your completed, current and remaining courses" />
      <AcademicHistoryView studentId="me" hideTranscript />
    </>
  );
}
