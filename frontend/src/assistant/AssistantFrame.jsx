import { useEffect } from 'react';
import { AssistantProvider, useAssistant } from './AssistantProvider';
import AssistantPanel from './AssistantPanel';
import AssistantLauncher from './AssistantLauncher';
import { resetPrefill } from './prefill';
import { DriverProvider } from './driver/DriverProvider';
import GhostLayer from './driver/GhostLayer';
import useAutoRun from './driver/useAutoRun';
import './assistant.css';

/**
 * "Hey Slotify" around the signed-in app (mounted once by AppLayout, Module 1, around its AppShell).
 * Always the SAME tree, [app][panel] in a flex row, so opening / closing the panel never remounts the page: on a wide
 * screen the panel is DOCKED (the page area gets 380px narrower, nothing is covered); below 1100px it opens over the page.
 * One provider per user (key = user id): another user, or a logout, starts with an empty chat.
 */
function Frame({ children }) {
  const { open, messages } = useAssistant();
  useAutoRun(messages); // "show me …" replies glide to the page by themselves (driver/useAutoRun.js)
  return (
    <div className={`hs-frame${open ? ' hs-frame--open' : ''}`}>
      {children}
      {open && <AssistantPanel />}
      {!open && <AssistantLauncher />}
      <GhostLayer />
    </div>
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
