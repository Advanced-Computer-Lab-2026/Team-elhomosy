import TermsPage from './pages/TermsPage';
import CoursesPage from './pages/CoursesPage';
import DraftSchedulePage from './pages/DraftSchedulePage';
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
  { path: '/advising-students/:studentId/draft-schedule', element: <DraftSchedulePage />, roles: ['advisor', 'coordinator'] },
  { path: '/students/:studentId/draft-schedule', element: <DraftSchedulePage />, roles: ['coordinator'] },
 
];

export default routes;
