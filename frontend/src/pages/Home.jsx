import { useAuth } from '../context/AuthContext';
import { Spinner } from '../components/ui';
import AdminDashboard from './dashboard/AdminDashboard';
import CoordinatorDashboard from './dashboard/CoordinatorDashboard';
import AdvisorDashboard from './dashboard/AdvisorDashboard';
import AdvisingStudentDashboard from './dashboard/AdvisingStudentDashboard';
import NormalStudentDashboard from './dashboard/NormalStudentDashboard';
import './dashboard/dashboard.css';

/**
 * Home = the dashboard of the logged-in role (users land here after logging in).
 * Each dashboard shows live information and what needs attention, not a copy of the sidebar links.
 */
export default function Home() {
  const { user } = useAuth();
  if (!user) return <Spinner />;

  switch (user.role) {
    case 'admin':
      return <AdminDashboard user={user} />;
    case 'coordinator':
      return <CoordinatorDashboard user={user} />;
    case 'advisor':
      return <AdvisorDashboard user={user} />;
    case 'student':
      return user.student?.studentType === 'advising' ? (
        <AdvisingStudentDashboard user={user} />
      ) : (
        <NormalStudentDashboard user={user} />
      );
    default:
      return <Spinner />;
  }
}
