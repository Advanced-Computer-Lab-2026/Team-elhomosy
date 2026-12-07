import { lazy } from 'react';
const AppointmentsPage = lazy(() => import('./pages/AppointmentsPage')); // loaded when the route is opened

/**
 * Module 11 (Advising appointments) pages. Only the Module 11 owner edits this file.
 * One URL for everyone: the page shows the advisor's, the advising student's or the coordinator's view.
 * Sidebar links are NOT defined here: they live in src/config/navigation.js.
 */
const routes = [
  { path: '/appointments', element: <AppointmentsPage />, roles: ['advisor', 'coordinator', 'advising_student'] },
];

export default routes;
