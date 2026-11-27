import { lazy } from 'react';
import { ToCoursesStep, ToWorkspace } from './journey/OldScheduleRedirects';
const AdvisorsPage = lazy(() => import('./pages/AdvisorsPage')); // loaded when the route is opened
const AdvisingStudentsPage = lazy(() => import('./pages/AdvisingStudentsPage')); // loaded when the route is opened
const AdvisingStudentDetailsPage = lazy(() => import('./pages/AdvisingStudentDetailsPage')); // loaded when the route is opened
const SlotChangeRequestsPage = lazy(() => import('./pages/SlotChangeRequestsPage')); // loaded when the route is opened
const SlotChangeRequestDetailsPage = lazy(() => import('./pages/SlotChangeRequestDetailsPage')); // loaded when the route is opened
const AdvisingSchedulingPage = lazy(() => import('./pages/AdvisingSchedulingPage')); // loaded when the route is opened

/**
 * Module 5 pages. Only the Module 5 owner edits this file.
 * roles: [] = any logged-in user. Use 'student', 'advisor', 'coordinator', 'admin',
 *        or 'normal_student' / 'advising_student' for one student type.
 * Sidebar links are NOT defined here: add/change them in src/config/navigation.js.
 * public: true = no login needed.
 */
const routes = [
  { path: '/advisors', element: <AdvisorsPage />, roles: ['coordinator'] },
  { path: '/advising-students', element: <AdvisingStudentsPage />, roles: ['advisor', 'coordinator'] },
  { path: '/advising-students/:id', element: <AdvisingStudentDetailsPage />, roles: ['advisor', 'coordinator'] },
  // Advising scheduling: the viewer's work queue + one student's 3-step journey (reqs 62-63, 70-82): courses · groups · review
  { path: '/advising-scheduling', element: <AdvisingSchedulingPage />, roles: ['advisor', 'coordinator'] },
  { path: '/advising-scheduling/:studentId/:step', element: <AdvisingSchedulingPage />, roles: ['advisor', 'coordinator'] },
  // the journey's old URLs: one journey URL now (replace)
  { path: '/advising-students/:id/schedule', element: <ToCoursesStep />, roles: ['advisor', 'coordinator'] },
  { path: '/advising-students/:id/schedule/:step', element: <ToWorkspace />, roles: ['advisor', 'coordinator'] },
  { path: '/slot-change-requests', element: <SlotChangeRequestsPage />, roles: ['advisor', 'coordinator'] }, // reqs 43-45
  { path: '/slot-change-requests/:id', element: <SlotChangeRequestDetailsPage />, roles: ['advisor', 'coordinator'] }, // req 46
];

export default routes;
