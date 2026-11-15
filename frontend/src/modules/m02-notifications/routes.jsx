import { Navigate } from 'react-router-dom';
import NotificationsPage from './pages/NotificationsPage';
import ForgotPasswordPage from './pages/ForgotPasswordPage';
import CalendarSyncPage from './pages/CalendarSyncPage';
import ProbationWarningsPage from './pages/ProbationWarningsPage';
import MyGraduationPlanPage from './pages/MyGraduationPlanPage';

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
  { path: '/calendar-sync', element: <CalendarSyncPage />, roles: ['student'] }, // req 116
  { path: '/probation-warnings', element: <ProbationWarningsPage />, roles: ['advisor', 'coordinator', 'admin'] }, // req 118
  { path: '/my-graduation-plan', element: <MyGraduationPlanPage />, roles: ['advising_student'] }, // reqs 114, 115
  // Req 121: reminders are automatic notifications and a dashboard card. Old reminder notifications linked here.
  { path: '/deadline-reminders', element: <Navigate to="/advising-schedules" replace />, roles: ['advisor', 'coordinator'] },
];

export default routes;
