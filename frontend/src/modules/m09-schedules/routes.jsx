import MySchedulePage from './pages/MySchedulePage';
import RegisteredCoursesPage from './pages/RegisteredCoursesPage';
import CourseDetailPage from './pages/CourseDetailPage';
import RemovalRequestsPage from './pages/RemovalRequestsPage';
import RemovalRequestDetailsPage from './pages/RemovalRequestDetailsPage';
import AdvisingSchedulesPage from './pages/AdvisingSchedulesPage';
import AdvisingScheduleDetailsPage from './pages/AdvisingScheduleDetailsPage';

/**
 * Module 9 pages. Only the Module 9 owner edits this file.
 * roles: [] = any logged-in user. Use 'student', 'advisor', 'coordinator', 'admin',
 *        or 'normal_student' / 'advising_student' for one student type.
 * Sidebar links are NOT defined here: add/change them in src/config/navigation.js.
 * public: true = no login needed.
 */
const routes = [
  { path: '/my-schedule', element: <MySchedulePage />, roles: ['normal_student', 'advising_student'] },
  { path: '/my-courses', element: <RegisteredCoursesPage />, roles: ['normal_student', 'advising_student'] },
  { path: '/my-courses/:courseId', element: <CourseDetailPage />, roles: ['normal_student', 'advising_student'] },
  { path: '/removal-requests', element: <RemovalRequestsPage />, roles: ['advisor', 'coordinator'] }, // reqs 65-67
  { path: '/removal-requests/:id', element: <RemovalRequestDetailsPage />, roles: ['advisor', 'coordinator'] }, // req 68
  { path: '/advising-schedules', element: <AdvisingSchedulesPage />, roles: ['advisor', 'coordinator'] }, // reqs 79-82
  { path: '/advising-schedules/:id', element: <AdvisingScheduleDetailsPage />, roles: ['advisor', 'coordinator'] }, // reqs 79-82
];

export default routes;