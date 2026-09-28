import NotificationsPage from './pages/NotificationsPage';
import ForgotPasswordPage from './pages/ForgotPasswordPage';

/**
 * Module 2 pages. Only the Module 2 owner edits this file.
 * roles: [] = any logged-in user. Use 'student', 'advisor', 'coordinator', 'admin',
 *        or 'normal_student' / 'advising_student' for one student type.
 * Sidebar links are NOT defined here: add/change them in src/config/navigation.js.
 * public: true = no login needed.
 */
const routes = [
  { path: '/notifications', element: <NotificationsPage />, roles: [] },
  { path: '/forgot-password', element: <ForgotPasswordPage />, public: true },
];

export default routes;
