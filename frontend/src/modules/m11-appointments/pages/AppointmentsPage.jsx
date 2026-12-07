import { PageHeader, EmptyState } from '../../../components/ui';
import { useAuth } from '../../../context/AuthContext';
import AdvisorAppointmentsPage from './AdvisorAppointmentsPage';
import StudentAppointmentsPage from './StudentAppointmentsPage';
import CoordinatorAppointmentsPage from './CoordinatorAppointmentsPage';

/**
 * /appointments: one URL, one view per role. The advisor's view is slice 1; the student's and the coordinator's
 * views are filled by the next slices.
 */
export default function AppointmentsPage() {
  const { user } = useAuth();
  if (user?.role === 'advisor') return <AdvisorAppointmentsPage />;
  if (user?.role === 'student') return <StudentAppointmentsPage />;
  if (user?.role === 'coordinator') return <CoordinatorAppointmentsPage />;

  const student = user?.role === 'student';
  return (
    <>
      <PageHeader title="Appointments" subtitle={student ? 'Book a meeting with your advisor.' : 'Advising meetings across all advisors.'} />
      <EmptyState icon="calendar" title="Coming soon" description="This page is being built." />
    </>
  );
}
