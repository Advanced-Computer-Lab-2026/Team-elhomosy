import { useState } from 'react';
import { useParams, useSearchParams } from 'react-router-dom';
import { PageHeader } from '../../../components/ui';
import { useAuth } from '../../../context/AuthContext';
import AcademicHistoryView from '../components/AcademicHistoryView';

/**
 * MODULE 10 (reqs 54, 55, 56, 61): an advising student's academic history, for advisors and coordinators.
 *   /advising-students/:id/academic-history?from=advising-students   (link from Module 5's student page)
 *   /advising-students/:id/academic-history?from=students            (link from Module 4's student page)
 * The breadcrumb leads back to the page the user came from, so nobody needs the browser's back button.
 * Unknown origin (e.g. a typed URL): coordinators go back to /students/:id, advisors to /advising-students/:id.
 * Advisors cannot open /students/:id (coordinator/admin only), so they always get the advising-students trail.
 */

function backTrail(from, role, id) {
  const advising = { list: { label: 'Advising students', to: '/advising-students' }, details: `/advising-students/${id}` };
  const students = { list: { label: 'Students', to: '/students' }, details: `/students/${id}` };
  if (role === 'advisor') return advising;
  if (from === 'advising-students') return advising;
  return students; // coordinator: from=students or unknown
}

export default function StudentAcademicHistoryPage() {
  const { id } = useParams();
  const [searchParams] = useSearchParams();
  const { user } = useAuth();
  const [history, setHistory] = useState(null);

  const student = history?.student;
  const trail = backTrail(searchParams.get('from'), user?.role, id);

  return (
    <>
      <PageHeader
        title="Academic history"
        req="54 · 55 · 56 · 61"
        subtitle={student ? `${student.fullName} · ${student.studentId}` : undefined}
        breadcrumbs={[trail.list, { label: student?.fullName ?? 'Student', to: trail.details }, { label: 'Academic history' }]}
      />
      <AcademicHistoryView studentId={id} staff onLoaded={setHistory} />
    </>
  );
}
