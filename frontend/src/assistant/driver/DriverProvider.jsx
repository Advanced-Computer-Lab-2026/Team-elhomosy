import { createContext, useCallback, useContext, useEffect, useRef } from 'react';
import { useLocation, useNavigate } from 'react-router-dom';
import { playOpen } from './playOpen';

/**
 * Gives the panel one function, play({ to, highlight }), bound to the router (navigate + the current location).
 * DEV ONLY: window.__hsPlayOpen(to, highlight) to try it from the browser console (temporary, for phase 3a testing).
 */
const DriverContext = createContext(null);

export function DriverProvider({ children }) {
  const navigate = useNavigate();
  const location = useLocation();
  const loc = useRef(location);
  loc.current = location;
  const play = useCallback((action) => playOpen(action, { navigate, location: loc.current }), [navigate]);

  useEffect(() => {
    if (!import.meta.env?.DEV) return undefined;
    window.__hsPlayOpen = (to, highlight) => play({ to, highlight });
    return () => {
      delete window.__hsPlayOpen;
    };
  }, [play]);

  return <DriverContext.Provider value={play}>{children}</DriverContext.Provider>;
}

// eslint-disable-next-line react-refresh/only-export-components
export function usePlay() {
  const play = useContext(DriverContext);
  if (!play) throw new Error('usePlay must be used inside <DriverProvider>');
  return play;
}
