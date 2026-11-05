import LoginPage from './pages/LoginPage';
import ActivityHistoryPage from './pages/ActivityHistoryPage';

/**
 * Module 1 pages. Only the Module 1 owner edits this file.
 * roles: [] = any logged-in user. Use 'student', 'advisor', 'coordinator', 'admin',
 *        or 'normal_student' / 'advising_student' for one student type.
 * Sidebar links are NOT defined here: add/change them in src/config/navigation.js.
 * public: true = no login needed.
 */
const routes = [
  { path: '/login', element: <LoginPage />, public: true },
  { path: '/activity-history', element: <ActivityHistoryPage />, roles: ['coordinator', 'admin'] }, // reqs 123-125
];

export default routes;
