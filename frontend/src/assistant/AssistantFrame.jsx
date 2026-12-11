import { useEffect } from 'react';
import { useLocation } from 'react-router-dom';
import { PageHeaderExtraContext } from '../components/ui';
import { AssistantProvider, useAssistant } from './AssistantProvider';
import AssistantPanel from './AssistantPanel';
import AssistantLauncher, { AssistantHotkey } from './AssistantLauncher';
import { resetPrefill } from './prefill';
import { DriverProvider } from './driver/DriverProvider';
import GhostLayer from './driver/GhostLayer';
import useAutoRun from './driver/useAutoRun';
import { ASSISTANT_PATH } from './routes';
import './assistant.css';

/**
 * "Hey Slotify" around the signed-in app (mounted once by AppLayout, Module 1, around its AppShell).
 * Always the SAME tree, [app][panel] in a flex row, so opening / closing the panel never remounts the page: on a wide
 * screen the panel is DOCKED (the page area gets 380px narrower, nothing is covered); below 1100px it opens over the page.
 * One provider per user (key = user id): another user, or a logout, starts with an empty chat.
 * The closed panel's "Hey Slotify" button is in each page's header, before the bell (PageHeaderExtraContext), not floating
 * over the page; Ctrl / Cmd + "/" opens the panel from anywhere.
 */
function Frame({ children }) {
  const { open, messages } = useAssistant();
  const onPage = useLocation().pathname === ASSISTANT_PATH; // the full page (AssistantPage) IS the chat: no panel, no header button
  const showPanel = open && !onPage;
  useAutoRun(messages); // "show me …" replies glide to the page by themselves (driver/useAutoRun.js)
  return (
    <PageHeaderExtraContext.Provider value={open || onPage ? null : <AssistantLauncher />}>
      <div className={`hs-frame${showPanel ? ' hs-frame--open' : ''}`}>
        {children}
        {showPanel && <AssistantPanel />}
        {!open && !onPage && <AssistantHotkey />}
        <GhostLayer />
      </div>
    </PageHeaderExtraContext.Provider>
  );
}

export default function AssistantFrame({ userId, children }) {
  useEffect(() => () => resetPrefill(), [userId]); // nothing drafted for one user is left for the next
  return (
    <AssistantProvider key={userId}>
      <DriverProvider>
        <Frame>{children}</Frame>
      </DriverProvider>
    </AssistantProvider>
  );
}
