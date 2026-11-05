import ProfilePage from './pages/ProfilePage';
import WalletPage from './pages/WalletPage';
import MyExtraHoursPage from './pages/MyExtraHoursPage';
import UserAccountsPage from './pages/UserAccountsPage';
import ExtraHoursRecordsPage from './pages/ExtraHoursRecordsPage';

/**
 * Module 3 pages. Only the Module 3 owner edits this file.
 * roles: [] = any logged-in user. Use 'student', 'advisor', 'coordinator', 'admin',
 *        or 'normal_student' / 'advising_student' for one student type.
 * Sidebar links are NOT defined here: add/change them in src/config/navigation.js.
 * public: true = no login needed.
 */
const routes = [
  { path: '/profile', element: <ProfilePage />, roles: [] },
  { path: '/wallet', element: <WalletPage />, roles: ['advising_student'] },
  { path: '/my-extra-hours', element: <MyExtraHoursPage />, roles: ['advising_student'] },
  { path: '/user-accounts', element: <UserAccountsPage />, roles: ['admin'] },
  { path: '/extra-hours', element: <ExtraHoursRecordsPage />, roles: ['coordinator', 'admin'] },
];

export default routes;
