import { useSyncExternalStore } from 'react';
import { Button } from '../../components/ui';
import { isBlocked, isDirty, setBlocked, subscribeBlocked } from './registry';
import { usePlaySteps } from './DriverProvider';

export const DIRTY_NOTE = 'You have unsaved changes on this page. Save or discard them first, then press Show me.';

/**
 * Under a proposal reply (phase 4): "Show me on the page" replays its steps. With the user's own unsaved edits on a page
 * nothing is filled: the note asks them to save or discard first (also shown when the auto-play was held back).
 */
export default function ShowMe({ id, steps }) {
  const playSteps = usePlaySteps();
  const blocked = useSyncExternalStore(subscribeBlocked, () => isBlocked(id), () => isBlocked(id));
  const show = () => {
    if (isDirty()) return setBlocked(id, true);
    setBlocked(id, false);
    playSteps(steps);
  };
  return (
    <div className="hs-showme">
      {blocked && (
        <p className="hs-showme__note" role="status">
          {DIRTY_NOTE}
        </p>
      )}
      <Button size="sm" variant="secondary" icon="arrowRight" onClick={show}>
        Show me on the page
      </Button>
    </div>
  );
}
