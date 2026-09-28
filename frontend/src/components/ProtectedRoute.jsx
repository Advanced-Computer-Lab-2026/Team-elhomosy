import { Navigate, useLocation } from 'react-router-dom';
import { useAuth, hasRole } from '../context/AuthContext';
import { Spinner } from './ui';

/** Wrap a page so only logged-in users with one of `roles` can see it. */
export default function ProtectedRoute({ roles, children }) {
  const { user, loading } = useAuth();
  const location = useLocation();

  if (loading) return <Spinner />;
  if (!user) return <Navigate to="/login" replace state={{ from: location }} />;
  if (!hasRole(user, roles)) return <Navigate to="/forbidden" replace />;
  return children;
}
