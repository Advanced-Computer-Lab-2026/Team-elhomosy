import { Link } from 'react-router-dom';
import { Icon, PageHeaderExtra } from '../../components/ui';
import { AllClear, dayMonth, plural } from './HomeParts';
import { Timeline } from './CoordinatorDashboard';
import { assistTarget } from '../../assistant/driver/assistId';
import './coordinator-dashboard.css';
import './student-home.css';

/**
 * The student homes (normal and advising) in the same style as the Coordinator Home:
 *   1. a teal band: "Welcome, <name>", the term line, the bell, and the term's dates as a timeline
 *   2. where things stand: two columns, a big number with a bar and a legend
 *   3. Needs your attention: two columns of groups; every row is one link (count tile, what, waited / due, arrow)
 * The styles are the Coordinator Home's (cd-*); student-home.css only adds the day strip and the day tile.
 */

export function StudentBand({ name, line, unread, points }) {
  return (
    <header className="cd-band" {...assistTarget('home.deadlines')}>
      <div className="cd-band__top">
        <div>
          <h1>{name ? `Welcome, ${name}` : 'Welcome'}</h1>
          <p className="cd-band__term">{line}</p>
        </div>
        <div className="cd-band__side">
          <PageHeaderExtra />
          <Link to="/notifications" className="cd-bell" aria-label={unread ? `Notifications, ${unread} unread` : 'Notifications'}>
            <Icon name="bell" size={17} />
            {unread > 0 && <span className="cd-bell__dot" />}
          </Link>
        </div>
      </div>
      <Timeline points={points} />
    </header>
  );
}

/** Where things stand: two columns ({ label, big, rest, bar: [{ n, tone }], legend: [{ label, tone }] } or any node). */
export function Stand({ left, right }) {
  return (
    <div className="cd-stand">
      <section className="cd-stand__col" aria-label={left.label}>
        {left.node}
      </section>
      <section className="cd-stand__col" aria-label={right.label}>
        {right.node}
      </section>
    </div>
  );
}

export function StandLine({ big, rest }) {
  return (
    <div className="cd-stand__line">
      <span>
        <strong>{big}</strong> {rest}
      </span>
    </div>
  );
}

/** parts: [{ key, n, tone: 'done' | 'review' | 'work' | 'none' | 'teal' | 'late' }] */
export function Bar({ parts, label }) {
  return (
    <span className="cd-bar" role="img" aria-label={label}>
      {parts
        .filter((p) => p.n > 0)
        .map((p) => (
          <span key={p.key} className={`is-${p.tone}`} style={{ flexGrow: p.n }} />
        ))}
    </span>
  );
}

export function Legend({ items }) {
  return (
    <span className="cd-legend">
      {items.map((i) => (
        <span key={i.key ?? i.label} className={`is-${i.tone}`}>
          {i.label}
        </span>
      ))}
    </span>
  );
}

/** "2 days · since 24 Nov" with a bar that fills over two weeks */
export function Age({ since }) {
  const days = Math.max(0, Math.floor((Date.now() - new Date(since).getTime()) / (24 * 60 * 60 * 1000)));
  const late = days >= 7;
  return (
    <span className="cd-age">
      <span className="cd-age__line">
        <b className={late ? 'is-late' : ''}>{plural(days, 'day')}</b>
        <span>· since {dayMonth(since)}</span>
      </span>
      <span className="cd-age__track">
        <span className={late ? 'is-late' : ''} style={{ width: `${Math.max(6, Math.min(100, (days / 14) * 100))}%` }} />
      </span>
    </span>
  );
}

export const Due = ({ children }) => <span className="cd-due">{children}</span>;

/** An icon in the count's place (tone: 'teal' | 'warn' | 'plain'). */
export const IconTile = ({ name, tone = 'teal' }) => (
  <span className={`sh-icontile${tone === 'teal' ? '' : ` is-${tone}`}`} aria-hidden="true">
    <Icon name={name} size={18} />
  </span>
);

/** A small calendar tile ("SAT / 28") used instead of a count for the next classes. */
export function DayTile({ date }) {
  const d = new Date(date);
  return (
    <span className="sh-daytile" aria-hidden="true">
      <small>{d.toLocaleDateString('en-GB', { weekday: 'short' }).toUpperCase()}</small>
      <b>{d.getDate()}</b>
    </span>
  );
}

/** One row = one link: a count (or a tile), what it is, a sub line, something on the right, an arrow. */
export function HomeRow({ to, n, tile, title, sub, right, label }) {
  return (
    <li className="cd-item">
      <Link to={to} className={`cd-row${right ? ' has-age' : ''}`} aria-label={label ?? title}>
        {tile ?? <b className="cd-row__n">{n}</b>}
        <span className="cd-row__text" title={sub}>
          <b>{title}</b>
          {sub && <span>{sub}</span>}
        </span>
        {right ?? <span />}
        <Icon name="chevRight" size={18} className="cd-row__go" />
      </Link>
    </li>
  );
}

export function HomeGroup({ title, aside, children, empty }) {
  const rows = [children].flat().filter(Boolean);
  if (!rows.length && !empty) return null;
  return (
    <div className="cd-group">
      <div className="cd-group__head">
        <h3>{title}</h3>
        {aside}
      </div>
      {rows.length ? <ul className="cd-rows">{rows}</ul> : <p className="sh-empty">{empty}</p>}
    </div>
  );
}

export const Chip = ({ children }) => <span className="cd-chip is-purple">{children}</span>;

/** Needs your attention: a heading with the item count, then the two columns (an "all clear" line when both are empty). */
export function Attention({ count, left, right }) {
  return (
    <section className="cd-attn" aria-labelledby="sh-attn-title" {...assistTarget('home.attention')}>
      <div className="cd-attn__head">
        <h2 id="sh-attn-title">Needs your attention</h2>
        {count > 0 && <span>{plural(count, 'item')}</span>}
      </div>
      {!left && !right ? (
        <div className="cd-attn__empty">
          <AllClear text="Nothing is waiting on you today" />
        </div>
      ) : (
        <div className="cd-attn__cols">
          {left && <div className="cd-attn__col">{left}</div>}
          {right && <div className="cd-attn__col">{right}</div>}
        </div>
      )}
    </section>
  );
}
