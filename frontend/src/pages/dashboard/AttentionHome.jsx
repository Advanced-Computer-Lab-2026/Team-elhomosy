import { Link } from 'react-router-dom';
import { Icon } from '../../components/ui';
import api from '../../api/client';
import { dayMonth, daysUntil, plural } from './HomeParts';
import './coordinator-dashboard.css'; // the teal band and its timeline (cd-band, cd-tl): the Coordinator Home's styles
import './attention-home.css';

/**
 * SHARED by Admin Home and Advisor Home (the Coordinator Home does not use this file):
 *   <HomeBand />         the flat teal band: "Welcome, <name>", the term, the bell, and the key dates (Timeline)
 *   <SummaryStrip />     two stats (1.6fr | 1fr): grey label, big number + words, a segmented bar, a small legend
 *   <SectionHead />      a 26px section heading + a quiet link or muted note on the right, a 2px dark rule under it
 *   <AttentionColumns /> two columns divided by a 1px line; each: optional title + description, then category rows
 *   <CategoryRow />      one whole-row link per CATEGORY: big count, title + subtitle, right text, chevron
 * No names on the Home: each row links to the page that lists those items.
 */

export const DAY = 24 * 60 * 60 * 1000;
export const LATE_DAYS = 7;

export const daysAgo = (d) => Math.max(0, Math.floor((Date.now() - new Date(d).getTime()) / DAY));
/** "2 students" / "1 student" */
export const countWords = (n, one, many = `${one}s`) => `${n} ${n === 1 ? one : many}`;
/**
 * The right text of a row from the dates of its items: "waiting 2 days" for one item, "longest wait 8 days" for more
 * ("today" when 0). Late (orange, bold) from 7 days. null when no item has a date (the row then shows no wait).
 */
export function waitOf(dates) {
  const times = dates.filter(Boolean).map((d) => new Date(d).getTime());
  if (!times.length) return null;
  const d = daysAgo(Math.min(...times));
  return {
    text: `${dates.length === 1 ? 'waiting' : 'longest wait'} ${d === 0 ? 'today' : plural(d, 'day')}`,
    tone: d >= LATE_DAYS ? 'late' : 'plain',
  };
}

/** q: { url, params, ...anything }. Resolves to { ...q, n, items } (empty when the list fails: the Home still shows). */
export function fetchInbox(q) {
  return api
    .get(q.url, { params: { ...q.params, limit: 100 } })
    .then((r) => ({ ...q, n: r.data.total ?? 0, items: r.data.items ?? [] }))
    .catch(() => ({ ...q, n: 0, items: [] }));
}

/* ------------------------------------------------------------------ the band */

/**
 * points: [{ key, label, date, tone: 'plain' | 'deadline' }], placed by date from today to the last one.
 * Under 640px the dates become a short vertical list (cd-tl--stack).
 */
export function Timeline({ points }) {
  const now = Date.now();
  const shown = points.filter((p) => p.date && new Date(p.date).getTime() >= now - DAY).sort((a, b) => new Date(a.date) - new Date(b.date));
  if (!shown.length) return null;
  const end = new Date(shown[shown.length - 1].date).getTime();
  const span = Math.max(DAY, end - now);
  // place by date, but keep at least ~20% between points so the labels never collide, and the last one at 100%
  const raw = shown.map((p) => Math.min(100, Math.max(0, ((new Date(p.date).getTime() - now) / span) * 100)));
  const pos = [];
  raw.forEach((x, i) => pos.push(i === 0 ? Math.max(x, 20) : Math.max(x, pos[i - 1] + 20)));
  const scale = pos[pos.length - 1] > 100 ? 100 / pos[pos.length - 1] : 1;
  const at = pos.map((x) => x * scale);
  // the rail is lit from today up to the first deadline
  const lit = at[Math.max(0, shown.findIndex((p) => p.tone === 'deadline'))];

  const all = [{ key: 'today', label: 'Today', when: dayMonth(new Date()), left: 0, tone: 'today' }].concat(
    shown.map((p, i) => {
      const days = daysUntil(p.date);
      return {
        key: p.key,
        label: p.label,
        when: `${dayMonth(p.date)} · ${days === 0 ? 'today' : `in ${plural(days, 'day')}`}`,
        left: at[i],
        tone: p.tone,
        last: i === shown.length - 1,
      };
    })
  );

  return (
    <div className="cd-tl cd-tl--stack" role="list" aria-label="Dates of the term">
      <span className="cd-tl__rail" />
      <span className="cd-tl__lit" style={{ width: `${lit}%` }} />
      {all.map((p) => (
        <span key={p.key} role="listitem" className={`cd-tl__pt is-${p.tone}${p.left === 0 ? ' is-first' : ''}${p.last ? ' is-last' : ''}`} style={{ left: `${p.left}%` }}>
          <b className="cd-tl__name">{p.label}</b>
          <span className="cd-tl__dotwrap">
            <i />
          </span>
          <span className="cd-tl__when">{p.when}</span>
        </span>
      ))}
    </div>
  );
}

/** The key dates, the same on both Homes: Today -> Advising (+ swap when on the same day) -> Teaching ends. */
export function keyDatePoints({ advisingDate, swapDate, teachingEnd }) {
  const sameDay = advisingDate && swapDate && Math.abs(new Date(advisingDate) - new Date(swapDate)) < DAY;
  return [
    { key: 'advising', label: sameDay ? 'Advising + swap deadline' : 'Advising deadline', date: advisingDate, tone: 'deadline' },
    { key: 'teaching', label: 'Teaching ends', date: teachingEnd, tone: 'plain' },
  ];
}

export function HomeBand({ user, term, unread = 0, points }) {
  return (
    <header className="cd-band">
      <div className="cd-band__top">
        <div>
          <h1>{user?.fullName ? `Welcome, ${user.fullName}` : 'Welcome'}</h1>
          <p className="cd-band__term">
            <b>{term ?? 'No current term'}</b>
          </p>
        </div>
        <Link to="/notifications" className="cd-bell" aria-label={unread ? `Notifications, ${unread} unread` : 'Notifications'}>
          <Icon name="bell" size={17} />
          {unread > 0 && <span className="cd-bell__dot" />}
        </Link>
      </div>
      {points && <Timeline points={points} />}
    </header>
  );
}

/* ------------------------------------------------------------------ the summary strip */

/**
 * stats: [{ label, value, words, bar: [{ key: 'done' | 'mid' | 'none', n, label }] }]
 * The legend names the bar's colours (no numbers: the big number says it). A stat at zero shows an empty grey bar.
 */
export function SummaryStrip({ stats }) {
  return (
    <div className="ah-stats">
      {stats.map((s) => {
        const parts = s.bar.filter((b) => b.n > 0);
        return (
          <section key={s.label} className="ah-stat" aria-label={s.label}>
            <span className="ah-stat__label">{s.label}</span>
            <span className="ah-stat__line">
              <strong>{s.value}</strong> {s.words}
            </span>
            <span className="ah-bar" role="img" aria-label={s.bar.map((b) => `${b.n} ${b.label}`).join(', ')}>
              {parts.map((b) => (
                <span key={b.key} className={`is-${b.key}`} style={{ flexGrow: b.n }} />
              ))}
            </span>
            <span className="ah-legend" aria-hidden="true">
              {s.bar.map((b) => (
                <span key={b.key} className={`is-${b.key}`}>
                  {b.label}
                </span>
              ))}
            </span>
          </section>
        );
      })}
    </div>
  );
}

/* ------------------------------------------------------------------ needs your attention */

/** A section heading (26px) with a quiet link or a muted note on the right, and a 2px dark rule under it. */
export function SectionHead({ id, title, link, note }) {
  return (
    <div className="ah-head">
      <h2 id={id}>{title}</h2>
      {link && (
        <Link to={link.to} className="ah-head__link">
          {link.label}
        </Link>
      )}
      {note && <span className="ah-head__note">{note}</span>}
    </div>
  );
}

/**
 * One whole-row link for one category.
 * r: { key, n, title, sub, right?: { text, tone: 'plain' | 'muted' | 'late' }, to, aria? }
 */
export function CategoryRow({ r }) {
  return (
    <li>
      <Link to={r.to} className="ah-row" aria-label={r.aria ?? [`${r.title}: ${r.n} ${r.sub ?? ''}`.trim(), r.right?.text].filter(Boolean).join(', ')}>
        <span className="ah-row__n">{r.n}</span>
        <span className="ah-row__text">
          <b title={r.title}>{r.title}</b>
          {r.sub && <span title={r.sub}>{r.sub}</span>}
        </span>
        <span className={`ah-row__right${r.right ? ` is-${r.right.tone}` : ''}`}>{r.right?.text}</span>
        <span className="ah-row__chev" aria-hidden="true">
          <Icon name="chevRight" size={16} />
        </span>
      </Link>
    </li>
  );
}

/**
 * column: { id, title?, desc?, rows, empty?: { title, text } }
 * A column without rows shows its calm empty state (or nothing, when it has no `empty`).
 */
function Column({ column }) {
  const titleId = column.title ? `ah-col-${column.id}` : undefined;
  return (
    <section className="ah-col" aria-labelledby={titleId}>
      {column.title && (
        <>
          <h3 id={titleId} className="ah-col__title">
            {column.title}
          </h3>
          <p className="ah-col__desc">{column.desc}</p>
        </>
      )}
      {column.rows.length > 0 ? (
        <ul className="ah-rows">
          {column.rows.map((r) => (
            <CategoryRow key={r.key} r={r} />
          ))}
        </ul>
      ) : (
        column.empty && (
          <div className="ah-empty">
            <span className="ah-empty__icon" aria-hidden="true">
              <Icon name="check" size={18} />
            </span>
            <span className="ah-empty__text">
              <b>{column.empty.title}</b>
              <span>{column.empty.text}</span>
            </span>
          </div>
        )
      )}
    </section>
  );
}

export function AttentionColumns({ columns }) {
  return (
    <div className="ah-cols">
      {columns.map((c) => (
        <Column key={c.id} column={c} />
      ))}
    </div>
  );
}
