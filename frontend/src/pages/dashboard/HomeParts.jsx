import { Fragment, useEffect, useState } from 'react';
import { Link } from 'react-router-dom';
import { Avatar, Icon, PageHeaderExtra, Skeleton } from '../../components/ui';
import api from '../../api/client';
import { daysLeft } from './widgets';
import './home-dashboard.css';

/**
 * The shared Home layout (Admin Home, Advisor Home): everything in ONE white card.
 *   <HomeCard>
 *     <TermHeader />      h1 + pill, then "Monday, 23 November · …"
 *     <SummaryStrip />    3 columns with 1px dividers: label · big number + small unit · bar or note
 *     <StatusRow />       h2 + pill, one sentence, one action (+ optional children, e.g. the stepper)
 *     <HomeColumns left={<AttentionList />} right={<KeyDates />} />   two columns whose headings and lines align
 *   </HomeCard>
 * Every piece is presentational: the pages load the data and pass it in.
 */

const DAY = 24 * 60 * 60 * 1000;
const utc = (value, opts) => new Date(value).toLocaleDateString('en-GB', { timeZone: 'Africa/Cairo', ...opts });
const MONTHS = ['Jan', 'Feb', 'Mar', 'Apr', 'May', 'Jun', 'Jul', 'Aug', 'Sep', 'Oct', 'Nov', 'Dec'];
/** "19 Sep" (three-letter months, never the browser's "Sept") */
export const dayMonth = (value) => `${new Date(value).getUTCDate()} ${MONTHS[new Date(value).getUTCMonth()]}`;
export const plural = (n, word) => `${n} ${word}${n === 1 ? '' : 's'}`;
/** "Monday, 23 November" */
export const todayLong = () => new Date().toLocaleDateString('en-GB', { weekday: 'long', day: 'numeric', month: 'long' });

/** Whole days until a date (0 on the day itself), or null when it has passed / is missing. */
export function daysUntil(date) {
  const left = daysLeft(date); // 1 on the day itself
  if (left == null || left <= 0) return null;
  return left - 1;
}

/** Week X of Y of the teaching period. */
export function teachingWeek(start, end, now = new Date()) {
  const s = new Date(start).getTime();
  const e = new Date(end).getTime();
  const total = Math.max(1, Math.ceil((e - s + DAY) / (7 * DAY)));
  if (now.getTime() < s) return { total, week: 0 };
  if (now.getTime() > e + DAY) return { total, week: total };
  return { total, week: Math.min(total, Math.floor((now.getTime() - s) / (7 * DAY)) + 1) };
}

/** fill: the card grows to the bottom of the page (Advisor Home). */
export function HomeCard({ busy, fill = false, children }) {
  return (
    <section className={`home-card${fill ? ' is-fill' : ''}`} aria-busy={busy || undefined}>
      {children}
    </section>
  );
}

/** tone: 'accent' | 'warning' | 'success' | 'neutral' | 'danger' */
export function Pill({ tone = 'neutral', dot = true, children }) {
  return (
    <span className={`home-pill is-${tone}`}>
      {dot && <span className="home-pill__dot" aria-hidden="true" />}
      {children}
    </span>
  );
}

/** The notification bell (the Home has no page header, so it sits at the top right of the card). */
function HomeBell() {
  const [unread, setUnread] = useState(0);
  useEffect(() => {
    let alive = true;
    api
      .get('/notifications/unread-count')
      .then(({ data }) => alive && setUnread(data.unreadCount ?? 0))
      .catch(() => {}); // the bell still works without the dot
    return () => {
      alive = false;
    };
  }, []);
  return (
    <span className="ot-row" style={{ gap: 'var(--space-2)', flexWrap: 'nowrap' }}>
      <PageHeaderExtra />
      <Link to="/notifications" className="ot-bell" aria-label={unread ? `Notifications, ${unread} unread` : 'Notifications'}>
        <Icon name="bell" size={17} />
        {unread > 0 && <span className="ot-bell__dot" />}
      </Link>
    </span>
  );
}

export function TermHeader({ title, pill, line }) {
  return (
    <header className="home-term">
      <div>
        <div className="home-term__title">
          <h1>{title}</h1>
          {pill}
        </div>
        <p className="home-muted">{line}</p>
      </div>
      <HomeBell />
    </header>
  );
}

/**
 * items: [{ label, value, unit, bar?: [{ value, tone: 'primary' | 'warning' | 'neutral' }], max?, note?, barLabel? }]
 */
export function SummaryStrip({ items }) {
  return (
    <dl className="home-strip" style={{ gridTemplateColumns: `repeat(${items.length}, minmax(0, 1fr))` }}>
      {items.map((it) => {
        const max = it.max ?? it.bar?.reduce((s, b) => s + b.value, 0) ?? 0;
        return (
          <div key={it.label} className="home-strip__col">
            <dt>{it.label}</dt>
            <dd>
              <span className="home-strip__value">
                <strong>{it.value}</strong>
                {it.unit && <span>{it.unit}</span>}
              </span>
              {it.bar && (
                <span className="home-bar" role="img" aria-label={it.barLabel}>
                  {it.bar
                    .filter((b) => b.value > 0 && max > 0)
                    .map((b) => (
                      <span key={b.tone} className={`is-${b.tone}`} style={{ width: `${(b.value / max) * 100}%` }} />
                    ))}
                </span>
              )}
              {it.note && <span className="home-strip__note">{it.note}</span>}
            </dd>
          </div>
        );
      })}
    </dl>
  );
}

/** h2 + pill, one muted sentence, the action on the right, then optional children (the stepper). */
export function StatusRow({ title, pill, text, action, children }) {
  return (
    <section className="home-status" aria-label={typeof title === 'string' ? title : undefined}>
      <div className="home-status__top">
        <div className="home-status__text">
          <div className="home-status__title">
            <h2>{title}</h2>
            {pill}
          </div>
          <p className="home-muted">{text}</p>
        </div>
        {action && <div className="home-status__action">{action}</div>}
      </div>
      {children}
    </section>
  );
}

/**
 * The horizontal setup stepper (vertical on a phone). steps: [{ label, sub, done }]; the first not-done step is current.
 */
export function Stepper({ steps }) {
  const current = steps.findIndex((s) => !s.done);
  return (
    <ol className="home-steps">
      {steps.map((s, i) => {
        const state = s.done ? 'done' : i === current ? 'current' : 'todo';
        // the line INTO this step: solid when both ends are done, dashed amber into the current step
        const into = i === 0 ? null : state === 'done' ? 'done' : state === 'current' ? 'current' : 'todo';
        return (
          <li key={s.label} className={`home-step is-${state}`} aria-current={state === 'current' ? 'step' : undefined}>
            <span className="home-step__track">
              {into && <span className={`home-step__line is-${into}`} aria-hidden="true" />}
              <span className="home-step__dot">{s.done ? <Icon name="check" size={16} strokeWidth={2.4} /> : i + 1}</span>
            </span>
            <span className="home-step__label">{s.label}</span>
            <span className="home-step__sub">{s.sub}</span>
            {s.done && <span className="ot-sr-only"> (done)</span>}
          </li>
        );
      })}
    </ol>
  );
}

/** The two aligned columns: "Needs attention" (flexible) and "Key dates" (360px). */
export function HomeColumns({ left, right }) {
  return (
    <div className="home-cols">
      <div className="home-col">{left}</div>
      <div className="home-col">{right}</div>
    </div>
  );
}

/** The SAME heading on both columns: 18px, 32px tall, 12px below, the action on the right. */
export function SectionHeading({ id, title, action }) {
  return (
    <div className="home-head">
      <h2 id={id}>{title}</h2>
      {action}
    </div>
  );
}

export function CountPill({ n }) {
  return <span className="home-count">{n}</span>;
}

/**
 * "Needs attention". groups: [{ id, title, hint, tone: 'warning' | 'danger' | 'neutral', rows: [...], more? }]
 * row: { key, lead (code or { avatar: name }), title, sub, right?, action: { label, to } }
 * Empty groups are hidden; with no rows at all, `empty` shows instead.
 */
export function AttentionList({ groups, empty }) {
  const shown = groups.filter((g) => g.rows.length > 0);
  const total = shown.reduce((s, g) => s + g.rows.length, 0);
  return (
    <section aria-labelledby="home-attention">
      <SectionHeading id="home-attention" title="Needs attention" />
      <ul className="home-list">
        {shown.length === 0 && <li className="home-list__empty">{empty}</li>}
        {shown.map((g) => (
          <Fragment key={g.id}>
            <li className="home-group">
              <span className={`home-dot is-${g.tone}`} aria-hidden="true" />
              <strong>{g.title}</strong>
              <span className="home-muted">{g.hint}</span>
            </li>
            {g.rows.map((r) => (
              <li key={r.key} className="home-row">
                <span className="home-row__lead">{typeof r.lead === 'object' && r.lead?.avatar ? <Avatar name={r.lead.avatar} size={32} /> : <span className="ot-mono">{r.lead}</span>}</span>
                <span className="home-row__text">
                  <strong title={r.title}>{r.title}</strong>
                  <span className="home-muted" title={r.sub}>
                    {r.sub}
                  </span>
                </span>
                <span className="home-row__end">
                  {r.right}
                  {r.action && (
                    <Link to={r.action.to} className="home-link" aria-label={r.action.aria}>
                      {r.action.label}
                    </Link>
                  )}
                </span>
              </li>
            ))}
            {g.more && (
              <li className="home-more">
                <Link to={g.more.to} className="home-link">
                  {g.more.label}
                </Link>
              </li>
            )}
          </Fragment>
        ))}
      </ul>
    </section>
  );
}

/**
 * "Key dates": items [{ label, date, note?, neutral?, muted? }] (missing / passed dates are skipped). edit: { to } or null.
 *   note     a muted 13px line under the title
 *   neutral  grey tile + grey pill even when close (not a deadline, e.g. the system's reminder)
 *   muted    the whole row muted (e.g. a reminder that won't be sent)
 * sortByDate: soonest first.
 */
export function KeyDates({ items, edit, sortByDate = false }) {
  const rows = items.filter((i) => i.date && daysUntil(i.date) !== null);
  if (sortByDate) rows.sort((a, b) => new Date(a.date) - new Date(b.date)); // stable: same-day rows keep their order
  return (
    <section aria-labelledby="home-dates">
      <SectionHeading
        id="home-dates"
        title="Key dates"
        action={
          edit ? (
            <Link to={edit.to} className="home-link">
              Edit
            </Link>
          ) : null
        }
      />
      <ul className="home-list">
        {rows.length === 0 && (
          <li className="home-list__empty">
            <span className="home-muted">No dates coming up.</span>
          </li>
        )}
        {rows.map((i) => {
          const n = daysUntil(i.date);
          const soon = n <= 30;
          const tone = i.neutral || !soon ? 'muted' : n <= 7 ? 'danger' : 'warning';
          return (
            <li key={i.label} className={`home-row home-date${i.muted ? ' is-muted' : ''}`}>
              <span className={`home-date__tile is-${tone}`} aria-hidden="true">
                <span>{utc(i.date, { month: 'short' }).toUpperCase()}</span>
                <strong>{utc(i.date, { day: 'numeric' })}</strong>
              </span>
              <span className="home-row__text">
                <strong>{i.label}</strong>
                {i.note && <span className="home-date__note">{i.note}</span>}
                <span className="ot-sr-only">{utc(i.date, { day: 'numeric', month: 'long' })}</span>
              </span>
              <span className={`home-days ${soon && !i.neutral ? 'is-soon' : ''}`}>{n === 0 ? 'Today' : plural(n, 'day')}</span>
            </li>
          );
        })}
      </ul>
    </section>
  );
}

/** A success line ("Nothing needs your attention"), optionally with a link. */
export function AllClear({ text, link }) {
  return (
    <span className="home-clear">
      <Icon name="checkCircle" size={16} />
      {text}
      {link && (
        <Link to={link.to} className="home-link">
          {link.label}
        </Link>
      )}
    </span>
  );
}

/**
 * Loading: grey blocks in the shape of the Home (band, the two stats, "Needs your attention" in two columns), built from the
 * shared Skeleton pieces. Used by every Home as the skeleton of <PageState>; its heights follow the real rows (`--row`).
 */
export function HomeSkeleton({ left = 3, right = 2 }) {
  const rows = (n) =>
    Array.from({ length: n }, (_, i) => (
      <li key={i} className="home-sk__row">
        <Skeleton width={36} height={36} />
        <span className="home-sk__lines">
          <Skeleton width={`${62 - ((i * 13) % 24)}%`} height={14} />
          <Skeleton width={`${44 - ((i * 9) % 16)}%`} height={12} />
        </span>
        <Skeleton width={90} height={12} className="home-sk__age" />
      </li>
    ));
  return (
    <div className="cd" role="status" aria-busy="true" aria-label="Loading">
      <div className="home-sk__band" aria-hidden="true">
        <Skeleton width="min(300px, 70%)" height={30} />
        <Skeleton width={160} height={14} />
        <div className="home-sk__dates">
          <Skeleton width={96} height={12} />
          <Skeleton width={120} height={12} />
          <Skeleton width={96} height={12} />
        </div>
      </div>
      <div className="home-sk__stand" aria-hidden="true">
        {[0, 1].map((i) => (
          <div key={i} className="home-sk__stat">
            <Skeleton width="55%" height={26} />
            <Skeleton width="100%" height={10} radius="var(--radius-pill)" />
            <Skeleton width="40%" height={12} />
          </div>
        ))}
      </div>
      <div className="home-sk__attn" aria-hidden="true">
        <Skeleton width={190} height={20} />
        <div className="home-sk__cols">
          {[left, right].map((n, c) => (
            <div key={c} className="home-sk__col">
              <Skeleton width={130} height={16} />
              <ul>{rows(n)}</ul>
            </div>
          ))}
        </div>
      </div>
    </div>
  );
}
