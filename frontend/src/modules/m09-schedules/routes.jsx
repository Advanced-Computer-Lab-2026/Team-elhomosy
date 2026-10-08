import MySchedulePage from './pages/MySchedulePage';
import RegisteredCoursesPage from './pages/RegisteredCoursesPage';
import CourseDetailPage from './pages/CourseDetailPage';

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
];

export default routes;