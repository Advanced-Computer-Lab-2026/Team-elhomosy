import { lazy } from 'react';
import { FromAssignGroups } from '../m05-advisors/journey/OldScheduleRedirects';
import { Navigate } from 'react-router-dom';
const OfferingsPage = lazy(() => import('./pages/OfferingsPage')); // loaded when the route is opened

/**
 * Module 7 pages. Only the Module 7 owner edits this file.
 * roles: [] = any logged-in user. Use 'student', 'advisor', 'coordinator', 'admin',
 *        or 'normal_student' / 'advising_student' for one student type.
 * Sidebar links are NOT defined here: add/change them in src/config/navigation.js.
 * public: true = no login needed.
 */
const routes = [
  { path: '/offerings', element: <OfferingsPage />, roles: ['admin'] },
  // Reqs 75-78 live on step 2 of the student's schedule journey (/advising-students/:id/schedule/groups)
  { path: '/assign-groups', element: <FromAssignGroups />, roles: ['advisor', 'coordinator'] },
  // Reqs 40-42 now live on My schedule (/my-schedule): pick a class in the week to ask for a change; requests are listed under it.
  { path: '/schedule-changes', element: <Navigate to="/my-schedule" replace />, roles: ['advising_student'] },
];

export default routes;