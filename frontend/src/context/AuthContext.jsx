import React, {
  createContext,
  useCallback,
  useContext,
  useEffect,
  useState,
} from "react";
import api from "../api/client";

const AuthContext = createContext(null);

export function AuthProvider({ children }) {
  // Mock coordinator user placed INSIDE AuthProvider
  const [user, setUser] = useState({
    _id: "dev-coordinator-id",
    name: "Academic Coordinator",
    email: "coordinator@guc.edu.eg",
    role: "coordinator",
  });
  const [loading, setLoading] = useState(false);

  const refresh = useCallback(async () => {
    try {
      const { data } = await api.get("/auth/me");
      setUser(data.user ?? data);
    } catch {
      // Keep mock user during testing
      // setUser(null);
    } finally {
      setLoading(false);
    }
  }, []);

  useEffect(() => {
    refresh();
  }, [refresh]);

  const login = async (email, password) => {
    const { data } = await api.post("/auth/login", { email, password });
    setUser(data.user ?? data);
    return data;
  };

  const logout = async () => {
    try {
      await api.post("/auth/logout");
    } finally {
      localStorage.removeItem("devToken");
      setUser(null);
    }
  };

  return (
    <AuthContext.Provider value={{ user, loading, login, logout, refresh }}>
      {children}
    </AuthContext.Provider>
  );
}

// eslint-disable-next-line react-refresh/only-export-components
export const useAuth = () => useContext(AuthContext);

/** Role helper used by routes and the sidebar: 'advising_student' / 'normal_student' are allowed as roles too. */
// eslint-disable-next-line react-refresh/only-export-components
export function hasRole(user, roles) {
  if (!roles || roles.length === 0) return true;
  if (!user) return false;
  if (roles.includes(user.role)) return true;
  if (user.role === "student")
    return roles.includes(`${user.student?.studentType}_student`);
  return false;
}
