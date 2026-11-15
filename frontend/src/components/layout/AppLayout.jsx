import { useNavigate } from 'react-router-dom';
import { AppShell, Sidebar } from '../ui';
import { useAuth } from '../../context/AuthContext';
import { navRoleOf } from '../../config/navigation';

/**
 * Frame for every signed-in page (Module 1 owns it): shared-ui AppShell + Sidebar.
 * Sidebar items come from config/navigation.js by role; each page renders its own <PageHeader>.
 */
export default function AppLayout() {
  const { user, logout } = useAuth();
  const navigate = useNavigate();

  const onLogout = async () => {
    await logout();
    navigate('/login');
  };

  return (
    <AppShell
      sidebar={
        <Sidebar
          brand="GUC Scheduling"
          role={navRoleOf(user)}
          user={user ? { name: user.fullName, email: user.email } : undefined}
          onLogout={onLogout}
        />
      }
    />
  );
}
