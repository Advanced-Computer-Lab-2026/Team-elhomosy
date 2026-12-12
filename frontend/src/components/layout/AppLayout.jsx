import { useEffect } from 'react';
import { Outlet, useLocation, useNavigate } from 'react-router-dom';
import { AppShell, Sidebar, SidebarSkeleton, SkeletonPage } from '../ui';
import { FrameContext } from './FrameContext';
import { useAuth } from '../../context/AuthContext';
import { NAV_BY_ROLE, navRoleOf } from '../../config/navigation';
import NavTrail from './NavTrail';
import PageErrorBoundary from './PageErrorBoundary';
import ReturnToMeeting from '../../modules/m11-appointments/components/ReturnToMeeting';
import AssistantFrame from '../../assistant/AssistantFrame'; // "Hey Slotify" panel, docked beside the page

const APP_NAME = 'Slotify';

/**
 * Browser tab title (UI audit F1): "<page title> – GUC Scheduling", read from the page's own heading so every page gets
 * its own title with no change in the modules. The Home heading is a welcome line, so it is just "Home".
 */
function useTabTitle(pathname) {
  useEffect(() => {
    let timer;
    const apply = () => {
      const heading = document.querySelector('main h1, [role="main"] h1, h1')?.textContent?.trim();
      const syncing = new URLSearchParams(window.location.search).has('calendar'); // the Calendar Sync pop-up is open
      const name = syncing ? 'Calendar Sync' : pathname === '/' ? 'Home' : heading;
      document.title = name ? `${name} – ${APP_NAME}` : APP_NAME;
    };
    const schedule = () => { clearTimeout(timer); timer = setTimeout(apply, 60); };
    apply();
    const observer = new MutationObserver(schedule);
    observer.observe(document.body, { childList: true, subtree: true, characterData: true });
    return () => { clearTimeout(timer); observer.disconnect(); };
  }, [pathname]);
}

/**
 * Frame for every signed-in page (Module 1 owns it): shared-ui AppShell + Sidebar.
 * Sidebar items come from config/navigation.js by role; each page renders its own <PageHeader>.
 */
export default function AppLayout() {
  const { user, loading, logout } = useAuth();
  const navigate = useNavigate();
  const location = useLocation();
  useTabTitle(location.pathname);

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
    <AssistantFrame userId={user?._id}>
    <AppShell
      sidebar={
        <Sidebar
          brand={<span className="ot-wordmark">Slot<span>ify</span></span>}
          role={navRoleOf(user)}
          user={user ? { name: user.fullName, email: user.email } : undefined}
          onLogout={onLogout}
        />
      }
    >
      {/* a page opened from a meeting's brief offers the way back to the notes (Module 11) */}
      <ReturnToMeeting />
      {/* remembers where each page was opened from, for the breadcrumbs (hooks/useCameFrom.js) */}
      <NavTrail items={NAV_BY_ROLE[navRoleOf(user)] ?? []} />
      {/* a page that throws shows its error here instead of blanking the whole app (the sidebar stays) */}
      <PageErrorBoundary resetKey={location.key}>
        <FrameContext.Provider value>
          <Outlet />
        </FrameContext.Provider>
      </PageErrorBoundary>
    </AppShell>
    </AssistantFrame>
  );
}
