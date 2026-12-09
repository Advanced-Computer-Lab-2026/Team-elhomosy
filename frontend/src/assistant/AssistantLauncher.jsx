import { useEffect } from 'react';
import { Icon } from '../components/ui';
import { useAssistant } from './AssistantProvider';

/** Ctrl / Cmd + "/" toggles the panel, anywhere in the app. Listened for in the CAPTURE phase and stopped, so the page's
 * own "/" search shortcut (SearchBar) does not also fire. */
export function useAssistantHotkey() {
  const { toggle } = useAssistant();
  useEffect(() => {
    const onKey = (e) => {
      if (e.key === '/' && (e.ctrlKey || e.metaKey) && !e.altKey) {
        e.preventDefault();
        e.stopPropagation();
        toggle();
      }
    };
    document.addEventListener('keydown', onKey, true);
    return () => document.removeEventListener('keydown', onKey, true);
  }, [toggle]);
}

/** The floating "Hey Slotify" button (bottom right), shown while the panel is closed. */
export default function AssistantLauncher() {
  const { openPanel } = useAssistant();
  useAssistantHotkey();
  const mac = typeof navigator !== 'undefined' && /Mac|iPhone|iPad/.test(navigator.platform ?? '');
  return (
    <button type="button" className="hs-launcher" onClick={openPanel} aria-label={`Open Hey Slotify (${mac ? '⌘' : 'Ctrl'} + /)`} title={`Hey Slotify (${mac ? '⌘' : 'Ctrl'} + /)`}>
      <Icon name="send" size={16} />
      <span>Hey Slotify</span>
    </button>
  );
}
