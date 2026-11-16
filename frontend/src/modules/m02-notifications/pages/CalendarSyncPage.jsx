import { Navigate, useLocation } from 'react-router-dom';

/**
 * MODULE 2: Calendar sync (req 116) is a pop-up on My Weekly Schedule now (components/CalendarSyncModal.jsx).
 * This route stays because the backend's Google OAuth callback always sends the browser back to
 * /calendar-sync?calendar=synced|connected|denied|error (PAGE in controllers/m02-calendar.controller.js).
 * It forwards to /my-schedule with the same query, and My Weekly Schedule opens the modal to show the result.
 * A plain /calendar-sync (an old link or bookmark) opens the modal too (?calendar=open).
 */
export default function CalendarSyncPage() {
  const { search } = useLocation();
  return <Navigate to={`/my-schedule${search || '?calendar=open'}`} replace />;
}
