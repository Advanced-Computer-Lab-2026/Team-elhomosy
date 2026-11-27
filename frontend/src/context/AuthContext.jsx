import { createContext, useCallback, useContext, useEffect, useState } from 'react';
import api from '../api/client';
import { invalidateShared } from '../api/sharedRead';

/**
 * Owned by Module 1. Gives every component the logged-in user:
 *   const { user, login, logout } = useAuth();
 *   user.role -> 'student' | 'advisor' | 'coordinator' | 'admin'
 *   user.student?.studentType -> 'normal' | 'advising'
 * Expects the backend to provide GET /auth/me, POST /auth/login, POST /auth/logout.
 */
const AuthContext = createContext(null);

export function AuthProvider({ children }) {
  const [user, setUser] = useState(null);
  const [loading, setLoading] = useState(true);

  const refresh = useCallback(async () => {
    try {
      const { data } = await api.get('/auth/me');
      setUser(data.user ?? data);
    } catch {
      setUser(null);
    } finally {
      setLoading(false);
    }
  }, []);

  useEffect(() => {
    refresh();
  }, [refresh]);

  const login = async (email, password) => {
    const { data } = await api.post('/auth/login', { email, password });
    invalidateShared(); // counts and cached reads of any earlier account
    setUser(data.user ?? data);
    return data;
  };

  const logout = async () => {
    try {
      await api.post('/auth/logout');
    } finally {
      localStorage.removeItem('devToken');
      invalidateShared();
      setUser(null);
    }
  };

  return <AuthContext.Provider value={{ user, loading, login, logout, refresh }}>{children}</AuthContext.Provider>;
}

// eslint-disable-next-line react-refresh/only-export-components
export const useAuth = () => useContext(AuthContext);

/** Role helper used by routes and the sidebar: 'advising_student' / 'normal_student' are allowed as roles too. */
// eslint-disable-next-line react-refresh/only-export-components
export function hasRole(user, roles) {
  if (!roles || roles.length === 0) return true;
  if (!user) return false;
  if (roles.includes(user.role)) return true;
  if (user.role === 'student') return roles.includes(`${user.student?.studentType}_student`);
  return false;
}
