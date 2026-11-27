import { lazy } from 'react';
const LoginPage = lazy(() => import('./pages/LoginPage')); // loaded when the route is opened
const ActivityHistoryPage = lazy(() => import('./pages/ActivityHistoryPage')); // loaded when the route is opened
const PendingWorkPage = lazy(() => import('./pages/PendingWorkPage')); // loaded when the route is opened
const FinancialRecordsExportPage = lazy(() => import('./pages/FinancialRecordsExportPage')); // loaded when the route is opened

/**
 * Module 1 pages. Only the Module 1 owner edits this file.
 * roles: [] = any logged-in user. Use 'student', 'advisor', 'coordinator', 'admin',
 *        or 'normal_student' / 'advising_student' for one student type.
 * Sidebar links are NOT defined here: add/change them in src/config/navigation.js.
 * public: true = no login needed.
 */
const routes = [
  { path: '/login', element: <LoginPage />, public: true },
  { path: '/pending-work', element: <PendingWorkPage />, roles: ['coordinator'] }, // req 122
  { path: '/activity-history', element: <ActivityHistoryPage />, roles: ['coordinator', 'admin'] }, // reqs 123-126
  { path: '/exports/financial-records', element: <FinancialRecordsExportPage />, roles: ['coordinator', 'admin'] }, // req 127
];

export default routes;
