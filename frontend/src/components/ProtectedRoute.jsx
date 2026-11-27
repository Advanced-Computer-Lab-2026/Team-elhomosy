import { useContext } from 'react';
import { Navigate, useLocation } from 'react-router-dom';
import { useAuth, hasRole } from '../context/AuthContext';
import { SkeletonPage } from './ui';
import AppLayout from './layout/AppLayout';
import { FrameContext } from './layout/FrameContext';

/**
 * Wrap a page so only logged-in users with one of `roles` can see it.
 * While /auth/me is on its way nothing redirects and nothing is blank: the frame is drawn at once (header, a sidebar
 * skeleton, a skeleton in the content area). Then: no session -> login, wrong role -> forbidden, else the page.
 */
export default function ProtectedRoute({ roles, children }) {
  const { user, loading } = useAuth();
  const location = useLocation();
  const inFrame = useContext(FrameContext);

  if (loading) return inFrame ? <SkeletonPage /> : <AppLayout />; // AppLayout draws the skeleton frame while loading
  if (!user) return <Navigate to="/login" replace state={{ from: location }} />;
  if (!hasRole(user, roles)) return <Navigate to="/forbidden" replace />;
  return children;
}
