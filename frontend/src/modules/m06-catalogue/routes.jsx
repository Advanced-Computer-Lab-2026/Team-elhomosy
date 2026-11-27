import { lazy } from 'react';
import { ToCoursesStep } from '../m05-advisors/journey/OldScheduleRedirects';
const TermsPage = lazy(() => import('./pages/TermsPage')); // loaded when the route is opened
const CoursesPage = lazy(() => import('./pages/CoursesPage')); // loaded when the route is opened
/**
 * Module 6 pages. Only the Module 6 owner edits this file.
 * roles: [] = any logged-in user. Use 'student', 'advisor', 'coordinator', 'admin',
 *        or 'normal_student' / 'advising_student' for one student type.
 * Sidebar links are NOT defined here: add/change them in src/config/navigation.js.
 * public: true = no login needed.
 */
const routes = [
  { path: '/terms', element: <TermsPage />, roles: ['admin'] },
  { path: '/courses', element: <CoursesPage />, roles: ['admin'] },
  // Reqs 62-63, 70-74 live on step 1 of the student's schedule journey (/advising-students/:id/schedule/courses)
  { path: '/advising-students/:studentId/draft-schedule', element: <ToCoursesStep />, roles: ['advisor', 'coordinator'] },
  { path: '/students/:studentId/draft-schedule', element: <ToCoursesStep />, roles: ['coordinator'] },
 
];

export default routes;
