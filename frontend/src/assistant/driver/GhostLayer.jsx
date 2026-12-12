import { useEffect, useState } from 'react';
import { createPortal } from 'react-dom';
import { getGhost, stopPlay, subscribeGhost } from './registry';

/**
 * The ghost cursor and the glow ring, drawn over the app in a portal. It never takes clicks (pointer-events: none),
 * except the small "Skip" link. Escape stops a play (and only the play: the panel stays open).
 */
export default function GhostLayer() {
  const [g, setG] = useState(getGhost);
  useEffect(() => subscribeGhost(setG), []);

  useEffect(() => {
    if (!g.playing) return undefined;
    const onKey = (e) => {
      if (e.key === 'Escape') {
        e.preventDefault();
        e.stopPropagation();
        stopPlay();
      }
    };
    document.addEventListener('keydown', onKey, true);
    return () => document.removeEventListener('keydown', onKey, true);
  }, [g.playing]);

  if (!g.playing && !g.ring) return null;
  return createPortal(
    <div className="hs-ghost" aria-hidden={!g.playing}>
      {g.cursor.visible && <span className="hs-ghost__cursor" style={{ transform: `translate(${g.cursor.x}px, ${g.cursor.y}px)` }} />}
      {g.ring && <span className="hs-ghost__ring" style={{ top: g.ring.top - 6, left: g.ring.left - 6, width: g.ring.width + 12, height: g.ring.height + 12 }} />}
      {g.playing && (
        <button type="button" className="hs-ghost__skip" onClick={stopPlay}>
          Skip
        </button>
      )}
    </div>,
    document.body
  );
}
