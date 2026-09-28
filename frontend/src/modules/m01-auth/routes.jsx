import LoginPage from './pages/LoginPage';

/**
 * Module 1 pages. Only the Module 1 owner edits this file.
 * roles: [] = any logged-in user. Use 'student', 'advisor', 'coordinator', 'admin',
 *        or 'normal_student' / 'advising_student' for one student type.
 * Sidebar links are NOT defined here: add/change them in src/config/navigation.js.
 * public: true = no login needed.
 */
const routes = [
  { path: '/login', element: <LoginPage />, public: true },
];

export default routes;
