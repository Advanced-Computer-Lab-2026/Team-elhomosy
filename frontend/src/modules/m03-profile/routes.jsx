import { lazy } from 'react';
const ProfilePage = lazy(() => import('./pages/ProfilePage')); // loaded when the route is opened
const WalletPage = lazy(() => import('./pages/WalletPage')); // loaded when the route is opened
const MyExtraHoursPage = lazy(() => import('./pages/MyExtraHoursPage')); // loaded when the route is opened
const UserAccountsPage = lazy(() => import('./pages/UserAccountsPage')); // loaded when the route is opened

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
];

export default routes;
