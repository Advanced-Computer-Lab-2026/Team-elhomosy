import { lazy } from 'react';
import { Navigate } from 'react-router-dom';
const AcademicHistoryPage = lazy(() => import('./pages/AcademicHistoryPage')); // loaded when the route is opened
const StudentAcademicHistoryPage = lazy(() => import('./pages/StudentAcademicHistoryPage')); // loaded when the route is opened
const GraduationPlansPage = lazy(() => import('./pages/GraduationPlansPage')); // loaded when the route is opened
const ExitExamRequestsPage = lazy(() => import('./pages/ExitExamRequestsPage')); // loaded when the route is opened
const StudentGraduationPlanPage = lazy(() => import('./pages/StudentGraduationPlanPage')); // loaded when the route is opened
const StudentExitExamPage = lazy(() => import('./pages/StudentExitExamPage')); // loaded when the route is opened

/**
 * Module 10 pages. Only the Module 10 owner edits this file.
 * roles: [] = any logged-in user. Use 'student', 'advisor', 'coordinator', 'admin',
 *        or 'normal_student' / 'advising_student' for one student type.
 * Sidebar links are NOT defined here: add/change them in src/config/navigation.js.
 * public: true = no login needed.
 *
 * The staff page has no sidebar link and two URLs, so the sidebar highlights the section the user came from:
 *   /advising-students/:id/academic-history   linked from Module 5's student page (advisor, coordinator)
 *   /students/:id/academic-history            linked from Module 4's student page (coordinator)
 * The student's page links to ONE page for the graduation plan and the exit exam (not a tab of the history):
 *   /advising-students/:id/graduation-plan   (advisor, coordinator)
 *   /students/:id/graduation-plan            (coordinator)
 * (/…/exit-exam only redirects there: old links and notifications.)
 */
const routes = [
  { path: '/academic-history', element: <AcademicHistoryPage />, roles: ['advising_student'] },
  // Reqs 55-56: the transcript is part of the Academic history page now; old links land there.
  { path: '/transcript', element: <Navigate to="/academic-history" replace />, roles: ['advising_student'] },
  { path: '/advising-students/:id/academic-history', element: <StudentAcademicHistoryPage />, roles: ['advisor', 'coordinator'] },
  { path: '/students/:id/academic-history', element: <StudentAcademicHistoryPage />, roles: ['coordinator'] },
  { path: '/advising-students/:id/graduation-plan', element: <StudentGraduationPlanPage />, roles: ['advisor', 'coordinator'] }, // reqs 60, 103-107
  { path: '/students/:id/graduation-plan', element: <StudentGraduationPlanPage />, roles: ['coordinator'] },
  { path: '/advising-students/:id/exit-exam', element: <StudentExitExamPage />, roles: ['advisor', 'coordinator'] }, // reqs 108-109, 115
  { path: '/students/:id/exit-exam', element: <StudentExitExamPage />, roles: ['coordinator'] },
  { path: '/graduation-plans', element: <GraduationPlansPage />, roles: ['advisor', 'coordinator'] }, // reqs 110-113
  { path: '/exit-exams', element: <ExitExamRequestsPage />, roles: ['advisor', 'coordinator'] }, // reqs 108-109
];

export default routes;
