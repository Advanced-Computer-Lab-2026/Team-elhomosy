import OfferingsPage from './pages/OfferingsPage';

/**
 * Module 7 pages. Only the Module 7 owner edits this file.
 * roles: [] = any logged-in user. Use 'student', 'advisor', 'coordinator', 'admin',
 *        or 'normal_student' / 'advising_student' for one student type.
 * Sidebar links are NOT defined here: add/change them in src/config/navigation.js.
 * public: true = no login needed.
 */
const routes = [
  { path: '/offerings', element: <OfferingsPage />, roles: ['admin'] },
];

export default routes;
