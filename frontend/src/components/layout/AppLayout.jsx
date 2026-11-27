import { Outlet, useLocation, useNavigate } from 'react-router-dom';
import { AppShell, Sidebar, SidebarSkeleton, SkeletonPage } from '../ui';
import { FrameContext } from './FrameContext';
import { useAuth } from '../../context/AuthContext';
import { NAV_BY_ROLE, navRoleOf } from '../../config/navigation';
import NavTrail from './NavTrail';
import PageErrorBoundary from './PageErrorBoundary';

/**
 * Frame for every signed-in page (Module 1 owns it): shared-ui AppShell + Sidebar.
 * Sidebar items come from config/navigation.js by role; each page renders its own <PageHeader>.
 */
export default function AppLayout() {
  const { user, loading, logout } = useAuth();
  const navigate = useNavigate();
  const location = useLocation();

  const onLogout = async () => {
    await logout();
    navigate('/login');
  };

  // While /auth/me is on its way the frame is already here: a sidebar skeleton (no items from any earlier session) and a
  // skeleton in the content area. The real items and the page replace them when the user arrives.
  if (loading) {
    return (
      <AppShell sidebar={<SidebarSkeleton />}>
        <SkeletonPage />
      </AppShell>
    );
  }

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
    >
      {/* remembers where each page was opened from, for the breadcrumbs (hooks/useCameFrom.js) */}
      <NavTrail items={NAV_BY_ROLE[navRoleOf(user)] ?? []} />
      {/* a page that throws shows its error here instead of blanking the whole app (the sidebar stays) */}
      <PageErrorBoundary resetKey={location.key}>
        <FrameContext.Provider value>
          <Outlet />
        </FrameContext.Provider>
      </PageErrorBoundary>
    </AppShell>
  );
}
