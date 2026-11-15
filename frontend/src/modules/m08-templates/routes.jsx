import TemplatesPage from './pages/TemplatesPage';
import TemplateEditorPage from './pages/TemplateEditorPage';
import StudentGroupsPage from './pages/StudentGroupsPage';
import SwapGroupsPage from './pages/SwapGroupsPage';
import PreferencesPage from './pages/PreferencesPage';
import StudentPreferencesPage from './pages/StudentPreferencesPage';
import ExtraHoursRequestsPage from './pages/ExtraHoursRequestsPage';
import ExtraHoursRequestPage from './pages/ExtraHoursRequestPage';
import NewExtraHoursPage from './pages/NewExtraHoursPage';

/**
 * Module 8 pages. Only the Module 8 owner edits this file.
 * roles: [] = any logged-in user. Use 'student', 'advisor', 'coordinator', 'admin',
 *        or 'normal_student' / 'advising_student' for one student type.
 * Sidebar links are NOT defined here: add/change them in src/config/navigation.js.
 * public: true = no login needed.
 */
const routes = [
  { path: '/templates', element: <TemplatesPage />, roles: ['coordinator'] },
  { path: '/templates/new', element: <TemplateEditorPage />, roles: ['coordinator'] }, // req 28
  { path: '/templates/:id/edit', element: <TemplateEditorPage />, roles: ['coordinator'] }, // req 29
  { path: '/student-groups', element: <StudentGroupsPage />, roles: ['coordinator'] }, // req 30
  { path: '/swap-groups', element: <SwapGroupsPage />, roles: ['normal_student'] },
  { path: '/preferences', element: <PreferencesPage />, roles: ['advising_student'] },
  { path: '/advising-students/:id/preferences', element: <StudentPreferencesPage />, roles: ['advisor', 'coordinator'] }, // req 58
  { path: '/extra-hours-requests', element: <ExtraHoursRequestsPage />, roles: ['advisor', 'coordinator'] }, // reqs 84-86
  { path: '/extra-hours-requests/new', element: <NewExtraHoursPage />, roles: ['advisor'] }, // req 83
  { path: '/extra-hours-requests/:id', element: <ExtraHoursRequestPage />, roles: ['advisor', 'coordinator'] }, // reqs 84, 87, 96
];

export default routes;
