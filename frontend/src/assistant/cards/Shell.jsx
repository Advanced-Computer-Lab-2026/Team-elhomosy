import { Link } from 'react-router-dom';
import { isAppPath } from '../actions';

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

/** A label that links to an app page when `to` is an app path, plain text otherwise. */
export function MaybeLink({ to, children }) {
  return isAppPath(to) ? <Link to={to} className="hs-link">{children}</Link> : <>{children}</>;
}

/** Badge tone for the work-queue priorities. */
export const PRIORITY_TONE = { high: 'danger', normal: 'warning', low: 'neutral' };
