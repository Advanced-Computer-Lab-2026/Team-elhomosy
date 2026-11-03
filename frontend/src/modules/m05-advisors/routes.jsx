import AdvisorsPage from './pages/AdvisorsPage';
import AdvisingStudentsPage from './pages/AdvisingStudentsPage';
import AdvisingStudentDetailsPage from './pages/AdvisingStudentDetailsPage';
import SlotChangeRequestsPage from './pages/SlotChangeRequestsPage';
import SlotChangeRequestDetailsPage from './pages/SlotChangeRequestDetailsPage';

/**
 * Module 5 pages. Only the Module 5 owner edits this file.
 * roles: [] = any logged-in user. Use 'student', 'advisor', 'coordinator', 'admin',
 *        or 'normal_student' / 'advising_student' for one student type.
 * Sidebar links are NOT defined here: add/change them in src/config/navigation.js.
 * public: true = no login needed.
 */
const routes = [
  { path: '/advisors', element: <AdvisorsPage />, roles: ['coordinator'] },
  { path: '/advising-students', element: <AdvisingStudentsPage />, roles: ['advisor', 'coordinator'] },
  { path: '/advising-students/:id', element: <AdvisingStudentDetailsPage />, roles: ['advisor', 'coordinator'] },
  { path: '/slot-change-requests', element: <SlotChangeRequestsPage />, roles: ['advisor', 'coordinator'] }, // reqs 43-45
  { path: '/slot-change-requests/:id', element: <SlotChangeRequestDetailsPage />, roles: ['advisor', 'coordinator'] }, // req 46
];

export default routes;
