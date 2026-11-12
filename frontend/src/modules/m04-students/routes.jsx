import StudentsPage from './pages/StudentsPage';
import StudentDetailsPage from './pages/StudentDetailsPage';
import FinancialRecordsPage from './pages/FinancialRecordsPage';
import FinancialRecordDetailsPage from './pages/FinancialRecordDetailsPage';

/**
 * Module 4 pages. Only the Module 4 owner edits this file.
 * roles: [] = any logged-in user. Use 'student', 'advisor', 'coordinator', 'admin',
 *        or 'normal_student' / 'advising_student' for one student type.
 * Sidebar links are NOT defined here: add/change them in src/config/navigation.js.
 * public: true = no login needed.
 */
// Reqs 6-9 are the Coordinator's and Administrator's. Advisors use /advising-students (Module 5).
const routes = [
  { path: '/students', element: <StudentsPage />, roles: ['coordinator', 'admin'] },
  { path: '/students/:id', element: <StudentDetailsPage />, roles: ['coordinator', 'admin'] },
  { path: '/financial-records', element: <FinancialRecordsPage />, roles: ['coordinator', 'admin'] },
  { path: '/financial-records/:id', element: <FinancialRecordDetailsPage />, roles: ['coordinator', 'admin'] },
];

export default routes;
