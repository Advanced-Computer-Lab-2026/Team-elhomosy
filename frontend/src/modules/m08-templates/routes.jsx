import TemplatesPage from './pages/TemplatesPage';
import StudentGroupsPage from './pages/StudentGroupsPage';
import SwapGroupsPage from './pages/SwapGroupsPage';
import PreferencesPage from './pages/PreferencesPage';

/**
 * Module 8 pages. Only the Module 8 owner edits this file.
 * roles: [] = any logged-in user. Use 'student', 'advisor', 'coordinator', 'admin',
 *        or 'normal_student' / 'advising_student' for one student type.
 * Sidebar links are NOT defined here: add/change them in src/config/navigation.js.
 * public: true = no login needed.
 */
const routes = [
  { path: '/templates', element: <TemplatesPage />, roles: ['coordinator'] },
  { path: '/student-groups', element: <StudentGroupsPage />, roles: ['coordinator'] }, // req 30
  { path: '/swap-groups', element: <SwapGroupsPage />, roles: ['normal_student'] },
  { path: '/preferences', element: <PreferencesPage />, roles: ['advising_student'] },
];

export default routes;
