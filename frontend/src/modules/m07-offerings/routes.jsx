import OfferingsPage from './pages/OfferingsPage';
import AssignGroupsPage from './pages/AssignGroupsPage';
import { Navigate } from 'react-router-dom';

/**
 * Module 7 pages. Only the Module 7 owner edits this file.
 * roles: [] = any logged-in user. Use 'student', 'advisor', 'coordinator', 'admin',
 *        or 'normal_student' / 'advising_student' for one student type.
 * Sidebar links are NOT defined here: add/change them in src/config/navigation.js.
 * public: true = no login needed.
 */
const routes = [
  { path: '/offerings', element: <OfferingsPage />, roles: ['admin'] },
  { path: '/assign-groups', element: <AssignGroupsPage />, roles: ['advisor', 'coordinator'] }, // reqs 75-78
  // Reqs 40-42 now live on My schedule (/my-schedule): pick a class in the week to ask for a change; requests are listed under it.
  { path: '/schedule-changes', element: <Navigate to="/my-schedule" replace />, roles: ['advising_student'] },
];

export default routes;