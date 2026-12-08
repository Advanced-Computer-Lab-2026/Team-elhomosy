import { lazy } from 'react';
import { ToPreferences } from '../m05-advisors/journey/OldScheduleRedirects';
const TemplatesPage = lazy(() => import('./pages/TemplatesPage')); // loaded when the route is opened
const TemplateEditorPage = lazy(() => import('./pages/TemplateEditorPage')); // loaded when the route is opened
const StudentGroupsPage = lazy(() => import('./pages/StudentGroupsPage')); // loaded when the route is opened
const SwapGroupsPage = lazy(() => import('./pages/SwapGroupsPage')); // loaded when the route is opened
const SwapChainsPage = lazy(() => import('./pages/SwapChainsPage')); // loaded when the route is opened
const PreferencesPage = lazy(() => import('./pages/PreferencesPage')); // loaded when the route is opened
const ExtraHoursRequestsPage = lazy(() => import('./pages/ExtraHoursRequestsPage')); // loaded when the route is opened

/**
 * Module 8 pages. Only the Module 8 owner edits this file.
 * roles: [] = any logged-in user. Use 'student', 'advisor', 'coordinator', 'admin',
 *        or 'normal_student' / 'advising_student' for one student type.
 * Sidebar links are NOT defined here: add/change them in src/config/navigation.js.
 * public: true = no login needed.
 */
const routes = [
  { path: '/templates', element: <TemplatesPage />, roles: ['coordinator'] },
  { path: '/templates/new', element: <TemplateEditorPage />, roles: ['coordinator'] }, // req 28 (?term=&major=&semester=&group=)
  { path: '/templates/:id/edit', element: <TemplateEditorPage />, roles: ['coordinator'] }, // req 29
  { path: '/student-groups', element: <StudentGroupsPage />, roles: ['coordinator'] }, // req 30
  { path: '/swap-chains', element: <SwapChainsPage />, roles: ['coordinator'] }, // swap chains: approve a loop of group swaps
  { path: '/swap-groups', element: <SwapGroupsPage />, roles: ['normal_student'] },
  { path: '/preferences', element: <PreferencesPage />, roles: ['advising_student'] },
  // Req 58: the preferences are on the student's page (a drawer) and step 1 of the schedule journey (side panel)
  { path: '/advising-students/:id/preferences', element: <ToPreferences />, roles: ['advisor', 'coordinator'] },
  { path: '/extra-hours-requests', element: <ExtraHoursRequestsPage />, roles: ['advisor', 'coordinator'] }, // reqs 83-87, 96
];

export default routes;
