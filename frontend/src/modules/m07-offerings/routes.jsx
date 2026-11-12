import OfferingsPage from './pages/OfferingsPage';
import AssignGroupsPage from './pages/AssignGroupsPage';
import ScheduleChangesPage from './pages/ScheduleChangesPage';

/**
 * Module 7 pages. Only the Module 7 owner edits this file.
 * roles: [] = any logged-in user. Use 'student', 'advisor', 'coordinator', 'admin',
 *        or 'normal_student' / 'advising_student' for one student type.
 * Sidebar links are NOT defined here: add/change them in src/config/navigation.js.
 * public: true = no login needed.
 */
const routes = [
  { path: '/offerings', element: <OfferingsPage />, roles: ['admin'] },
  { path: '/assign-groups', element: <AssignGroupsPage />, roles: ['advisor', 'coordinator'] }, // reqs 75-78
  { path: '/schedule-changes', element: <ScheduleChangesPage />, roles: ['advising_student'] }, // reqs 40-42
];

export default routes;