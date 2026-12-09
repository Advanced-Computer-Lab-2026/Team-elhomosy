import { Link } from 'react-router-dom';
import { Icon, PageHeaderExtra } from '../../components/ui';
import api from '../../api/client';
import { dayMonth, daysUntil, plural } from './HomeParts';
import './coordinator-dashboard.css'; // the teal band and its timeline (cd-band, cd-tl): the Coordinator Home's styles
import './attention-home.css';

/**
 * SHARED by Admin Home and Advisor Home (the Coordinator Home does not use this file, but its cd-* styles do the work:
 * the two Homes are built to look exactly like it):
 *   <HomeBand />          the flat teal band: "Welcome, <name>", the term, the bell, and the key dates (Timeline)
 *   <SummaryStrip />      cd-stand: a big number + its words, the segmented cd-bar, the cd-legend; two stats, a 1px line between
 *   <AttentionSection />  cd-attn: "Needs your attention" + "{N} items", two columns of groups (cd-group: title + chip + rows)
 *   <Row />               cd-row: count tile, title + sub, the age block (days · since + bar) or nothing, a chevron; one link
 * No names on the Home: each row links to the page that lists those items.
 */

export const DAY = 24 * 60 * 60 * 1000;
export const LATE_DAYS = 7;

export const daysAgo = (d) => Math.max(0, Math.floor((Date.now() - new Date(d).getTime()) / DAY));
/** "2 students" / "1 student" */
export const countWords = (n, one, many = `${one}s`) => `${n} ${n === 1 ? one : many}`;
/**
 * How long the OLDEST of these dates has waited: { days, since, late } ("late" from 7 days), or null when no item has a date
 * (the row then shows no age block).
 */
export function waitOf(dates) {
  const times = dates.filter(Boolean).map((d) => new Date(d).getTime());
  if (!times.length) return null;
  const since = Math.min(...times);
  const days = daysAgo(since);
  return { days, since, late: days >= LATE_DAYS };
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
        <div className="cd-band__side">
          <PageHeaderExtra />
          <Link to="/notifications" className="cd-bell" aria-label={unread ? `Notifications, ${unread} unread` : 'Notifications'}>
            <Icon name="bell" size={17} />
            {unread > 0 && <span className="cd-bell__dot" />}
          </Link>
        </div>
      </div>
      {points && <Timeline points={points} />}
    </header>
  );
}

/* ------------------------------------------------------------------ the summary strip */

/**
 * stats: [{ label, value, words, bar: [{ key: 'done' | 'mid' | 'none', n, label }] }]  ('mid' is the coordinator's "in progress" tint)
 * Same markup as the Coordinator's "where things stand" (cd-stand): the big number and its words on one line, the bar, the legend.
 */
export function SummaryStrip({ stats }) {
  const tone = (k) => (k === 'mid' ? 'work' : k);
  return (
    <div className="cd-stand">
      {stats.map((s) => {
        const parts = s.bar.filter((b) => b.n > 0);
        return (
          <section key={s.label} className="cd-stand__col" aria-label={s.label}>
            <div className="cd-stand__line">
              <span>
                <strong>{s.value}</strong> {s.words}
              </span>
            </div>
            <span className="cd-bar" role="img" aria-label={s.bar.map((b) => `${b.n} ${b.label}`).join(', ')}>
              {parts.map((b) => (
                <span key={b.key} className={`is-${tone(b.key)}`} style={{ flexGrow: b.n }} />
              ))}
            </span>
            <span className="cd-legend">
              {parts.map((b) => (
                <span key={b.key} className={`is-${tone(b.key)}`}>
                  {b.n} {b.label}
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

/**
 * One whole-row link for one category (the Coordinator's Row).
 * r: { key, n, title, sub?, to, action?, age?: { days, since, late } }
 */
function Row({ r }) {
  return (
    <li className="cd-item">
      <Link to={r.to} className={`cd-row${r.age ? ' has-age' : ''}`} aria-label={`${r.action ?? 'Open'}: ${r.title} (${r.n})`}>
        <b className="cd-row__n">{r.n}</b>
        <span className="cd-row__text" title={r.sub}>
          <b>{r.title}</b>
          {r.sub && <span>{r.sub}</span>}
        </span>
        {r.age && (
          <span className="cd-age">
            <span className="cd-age__line">
              <b className={r.age.late ? 'is-late' : ''}>{plural(r.age.days, 'day')}</b>
              <span>· since {dayMonth(r.age.since)}</span>
            </span>
            <span className="cd-age__track">
              <span className={r.age.late ? 'is-late' : ''} style={{ width: `${Math.max(6, Math.min(100, (r.age.days / 14) * 100))}%` }} />
            </span>
          </span>
        )}
        <Icon name="chevRight" size={18} className="cd-row__go" />
      </Link>
    </li>
  );
}

/** The calm "nothing here" line (a check icon and a short text) under a group's heading. */
function Calm({ text }) {
  return (
    <div className="ah-empty">
      <span className="ah-empty__icon" aria-hidden="true">
        <Icon name="check" size={18} />
      </span>
      <span className="ah-empty__text">
        <b>{text}</b>
      </span>
    </div>
  );
}

/**
 * One group (the Coordinator's Group): a title, an optional count chip on the right, then its rows (oldest first when they have an age).
 * A group without rows is not drawn, unless it has `empty`: then its heading stays with that calm line under it.
 */
function Group({ title, chip, rows, empty }) {
  if (!rows.length && !empty) return null;
  if (!rows.length) {
    return (
      <div className="cd-group">
        <div className="cd-group__head">
          <h3>{title}</h3>
        </div>
        <Calm text={empty} />
      </div>
    );
  }
  const sorted = [...rows].sort((a, b) => (b.age?.days ?? -1) - (a.age?.days ?? -1));
  return (
    <div className="cd-group">
      <div className="cd-group__head">
        <h3>{title}</h3>
        {chip && <span className="cd-chip is-purple">{chip}</span>}
      </div>
      <ul className="cd-rows">
        {sorted.map((r) => (
          <Row key={r.key} r={r} />
        ))}
      </ul>
    </div>
  );
}

/**
 * "Needs your attention": the heading with "{N} items" on the right ("· oldest first" when the rows carry an age), then ALWAYS the
 * same two columns (so every person's Home has the same shape) while there is at least one item. A column's main group keeps its
 * heading with a calm line when it is empty (`empty`); the other groups are drawn only when they have rows. With no item at all:
 * one calm message and no columns.
 *   columns: [[{ id, title, chip?, rows, empty? }, ...], [...]]
 */
export function AttentionSection({ columns, emptyText = 'Nothing is waiting on you today' }) {
  const rows = columns.flat().flatMap((g) => g.rows);
  const aged = rows.some((r) => r.age);
  return (
    <section className="cd-attn" aria-labelledby="cd-attn-title">
      <div className="cd-attn__head">
        <h2 id="cd-attn-title">Needs your attention</h2>
        {rows.length > 0 && <span>{`${plural(rows.length, 'item')}${aged ? ' · oldest first' : ''}`}</span>}
      </div>
      {rows.length === 0 ? (
        <div className="cd-attn__empty">
          <Calm text={emptyText} />
        </div>
      ) : (
        <div className="cd-attn__cols">
          {columns.map((c, i) => (
            <div key={i} className="cd-attn__col">
              {c.map((g) => (
                <Group key={g.id} title={g.title} chip={g.chip} rows={g.rows} empty={g.empty} />
              ))}
            </div>
          ))}
        </div>
      )}
    </section>
  );
}
