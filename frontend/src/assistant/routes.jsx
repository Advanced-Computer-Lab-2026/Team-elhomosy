import { lazy } from 'react';
const AssistantPage = lazy(() => import('./AssistantPage')); // loaded when the route is opened

/** The full-page "Hey Slotify" chat. Every signed-in role may open it (the backend decides which tools each role gets). */
export const ASSISTANT_PATH = '/assistant';

const routes = [{ path: ASSISTANT_PATH, element: <AssistantPage /> }];

export default routes;
