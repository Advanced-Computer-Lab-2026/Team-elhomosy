import AcademicHistoryPage from './pages/AcademicHistoryPage';

/**
 * Module 10 pages. Only the Module 10 owner edits this file.
 * roles: [] = any logged-in user. Use 'student', 'advisor', 'coordinator', 'admin',
 *        or 'normal_student' / 'advising_student' for one student type.
 * Sidebar links are NOT defined here: add/change them in src/config/navigation.js.
 * public: true = no login needed.
 */
const routes = [
  { path: '/academic-history', element: <AcademicHistoryPage />, roles: ['advising_student'] },
];

export default routes;
