import { createContext, useCallback, useContext, useEffect, useMemo, useRef } from 'react';
import { useLocation, useNavigate } from 'react-router-dom';
import { playOpen } from './playOpen';
import { playSteps } from './playSteps';

/**
 * Gives the panel play({ to, highlight }) and playSteps(steps) (phase 4), bound to the router (navigate + the current location).
 * DEV ONLY: window.__hsPlayOpen(to, highlight) to try it from the browser console (temporary, for phase 3a testing).
 */
const DriverContext = createContext(null);

export function DriverProvider({ children }) {
  const navigate = useNavigate();
  const location = useLocation();
  const loc = useRef(location);
  loc.current = location;
  const play = useCallback((action) => playOpen(action, { navigate, location: loc.current }), [navigate]);
  const steps = useCallback((list) => playSteps(list, { navigate, location: loc.current }), [navigate]);
  const value = useMemo(() => ({ play, playSteps: steps }), [play, steps]);

  useEffect(() => {
    if (!import.meta.env?.DEV) return undefined;
    window.__hsPlayOpen = (to, highlight) => play({ to, highlight });
    return () => {
      delete window.__hsPlayOpen;
    };
  }, [play]);

  return <DriverContext.Provider value={value}>{children}</DriverContext.Provider>;
}

// eslint-disable-next-line react-refresh/only-export-components
export function usePlay() {
  const driver = useContext(DriverContext);
  if (!driver) throw new Error('usePlay must be used inside <DriverProvider>');
  return driver.play;
}

// eslint-disable-next-line react-refresh/only-export-components
export function usePlaySteps() {
  const driver = useContext(DriverContext);
  if (!driver) throw new Error('usePlaySteps must be used inside <DriverProvider>');
  return driver.playSteps;
}
