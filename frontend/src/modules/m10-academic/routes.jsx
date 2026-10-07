import AcademicHistoryPage from './pages/AcademicHistoryPage';
import StudentAcademicHistoryPage from './pages/StudentAcademicHistoryPage';

/**
 * Module 10 pages. Only the Module 10 owner edits this file.
 * roles: [] = any logged-in user. Use 'student', 'advisor', 'coordinator', 'admin',
 *        or 'normal_student' / 'advising_student' for one student type.
 * Sidebar links are NOT defined here: add/change them in src/config/navigation.js.
 * public: true = no login needed.
 *
 * The staff page has no sidebar link: Modules 5 and 4 link to it from their student pages with
 * ?from=advising-students or ?from=students, so its breadcrumb can lead back there.
 */
const routes = [
  { path: '/academic-history', element: <AcademicHistoryPage />, roles: ['advising_student'] },
  { path: '/advising-students/:id/academic-history', element: <StudentAcademicHistoryPage />, roles: ['advisor', 'coordinator'] },
];

export default routes;
