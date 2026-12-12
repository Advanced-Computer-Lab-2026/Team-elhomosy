import { isAppPath } from '../actions';
import { usePlay } from '../driver/DriverProvider';

/** The frame every card shares: a compact block with an optional title. */
export function CardShell({ title, tag, children, className = '' }) {
  return (
    <section className={`hs-card ${className}`}>
      {(title || tag) && (
        <header className="hs-card__head">
          {title && <h3 className="hs-card__title">{title}</h3>}
          {tag}
        </header>
      )}
      {children}
    </section>
  );
}

/**
 * A label that opens an app page when `to` is an app path (plain text otherwise). It goes through play like the OPEN
 * buttons: the ghost cursor glides there and rings the optional `highlight` target. A button styled as a link.
 */
export function MaybeLink({ to, highlight, children }) {
  const play = usePlay();
  if (!isAppPath(to)) return <>{children}</>;
  return (
    <button type="button" className="hs-link hs-link--button" onClick={() => play({ to, highlight })}>
      {children}
    </button>
  );
}

/** Badge tone for the work-queue priorities. */
export const PRIORITY_TONE = { high: 'danger', normal: 'warning', low: 'neutral' };
