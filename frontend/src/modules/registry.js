import { Suspense, createElement } from 'react';
import { SkeletonPage } from '../components/ui';
import m01 from './m01-auth/routes';
import m02 from './m02-notifications/routes';
import m03 from './m03-profile/routes';
import m04 from './m04-students/routes';
import m05 from './m05-advisors/routes';
import m06 from './m06-catalogue/routes';
import m07 from './m07-offerings/routes';
import m08 from './m08-templates/routes';
import m09 from './m09-schedules/routes';
import m10 from './m10-academic/routes';
import m11 from './m11-appointments/routes';
import assistant from '../assistant/routes'; // "Hey Slotify" full page (/assistant)

// All module routes (pages + who may open them). Nobody needs to edit this file.
// The sidebar is defined separately in src/config/navigation.js.
// Every page is loaded when its route is first opened (React.lazy in each module's routes.jsx); until it arrives the page
// area shows the shared skeleton inside the frame (the sidebar stays). Public pages (login ...) have no frame: nothing flashes.
const withFallback = (route) => ({
  ...route,
  element: createElement(Suspense, { fallback: route.public ? null : createElement(SkeletonPage) }, route.element),
});
export const moduleRoutes = [...m01, ...m02, ...m03, ...m04, ...m05, ...m06, ...m07, ...m08, ...m09, ...m10, ...m11, ...assistant].map(withFallback);
