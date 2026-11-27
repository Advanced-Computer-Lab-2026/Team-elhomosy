import { lazy } from 'react';
import { Navigate, useParams } from 'react-router-dom';
import { FromAdvisingSchedule } from '../m05-advisors/journey/OldScheduleRedirects';
const MySchedulePage = lazy(() => import('./pages/MySchedulePage')); // loaded when the route is opened
const RemovalRequestsPage = lazy(() => import('./pages/RemovalRequestsPage')); // loaded when the route is opened
const RemovalRequestDetailsPage = lazy(() => import('./pages/RemovalRequestDetailsPage')); // loaded when the route is opened

/**
 * Module 9 pages. Only the Module 9 owner edits this file.
 * roles: [] = any logged-in user. Use 'student', 'advisor', 'coordinator', 'admin',
 *        or 'normal_student' / 'advising_student' for one student type.
 * Sidebar links are NOT defined here: add/change them in src/config/navigation.js.
 * public: true = no login needed.
 */

/** Reqs 32-33 live on My week now: an old course link opens My week with that course selected. */
function CourseRedirect() {
  const { courseId } = useParams();
  return <Navigate to={`/my-schedule?course=${encodeURIComponent(courseId)}`} replace />;
}

const routes = [
  { path: '/my-schedule', element: <MySchedulePage />, roles: ['normal_student', 'advising_student'] }, // reqs 31-33, 49
  { path: '/my-courses', element: <Navigate to="/my-schedule" replace />, roles: ['normal_student', 'advising_student'] },
  { path: '/my-courses/:courseId', element: <CourseRedirect />, roles: ['normal_student', 'advising_student'] },
  { path: '/removal-requests', element: <RemovalRequestsPage />, roles: ['advisor', 'coordinator'] }, // reqs 65-67
  { path: '/removal-requests/:id', element: <RemovalRequestDetailsPage />, roles: ['advisor', 'coordinator'] }, // req 68
  // Reqs 79-82 live on step 3 of the student's schedule journey (/advising-students/:id/schedule/review)
  { path: '/advising-schedules', element: <Navigate to="/advising-scheduling" replace />, roles: ['advisor', 'coordinator'] },
  { path: '/advising-schedules/:id', element: <FromAdvisingSchedule />, roles: ['advisor', 'coordinator'] },
];

export default routes;