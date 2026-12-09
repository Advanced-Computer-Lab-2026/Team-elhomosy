import { lazy } from 'react';
const AppointmentsPage = lazy(() => import('./pages/AppointmentsPage')); // loaded when the route is opened
const MeetingPage = lazy(() => import('./pages/MeetingPage'));
const MeetingPlanPage = lazy(() => import('./pages/MeetingPlanPage'));

/**
 * Module 11 (Advising appointments) pages. Only the Module 11 owner edits this file.
 * /appointments: one URL, one view per role (the advisor's week calendar, the student's meetings, the coordinator's list).
 * /appointments/meetings/:id: a meeting's student brief; /plan: the meeting itself ("Plan the term together").
 * Sidebar links are NOT defined here: they live in src/config/navigation.js.
 */
const routes = [
  { path: '/appointments', element: <AppointmentsPage />, roles: ['advisor', 'coordinator', 'advising_student'] },
  { path: '/appointments/meetings/:id', element: <MeetingPage />, roles: ['advisor', 'coordinator'] },
  { path: '/appointments/meetings/:id/plan', element: <MeetingPlanPage />, roles: ['advisor', 'coordinator'] },
];

export default routes;
