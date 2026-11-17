import AcademicHistoryPage from './pages/AcademicHistoryPage';
import StudentAcademicHistoryPage from './pages/StudentAcademicHistoryPage';
import GraduationPlansPage from './pages/GraduationPlansPage';
import ExitExamRequestsPage from './pages/ExitExamRequestsPage';
import { Navigate } from 'react-router-dom';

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
 */
const routes = [
  { path: '/academic-history', element: <AcademicHistoryPage />, roles: ['advising_student'] },
  // Reqs 55-56: the transcript is part of the Academic history page now; old links land there.
  { path: '/transcript', element: <Navigate to="/academic-history" replace />, roles: ['advising_student'] },
  { path: '/advising-students/:id/academic-history', element: <StudentAcademicHistoryPage />, roles: ['advisor', 'coordinator'] },
  { path: '/students/:id/academic-history', element: <StudentAcademicHistoryPage />, roles: ['coordinator'] },
  { path: '/graduation-plans', element: <GraduationPlansPage />, roles: ['advisor', 'coordinator'] }, // reqs 110-113
  { path: '/exit-exams', element: <ExitExamRequestsPage />, roles: ['advisor', 'coordinator'] }, // reqs 108-109
];

export default routes;
