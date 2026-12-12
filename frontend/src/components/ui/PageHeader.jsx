import { createContext, Fragment, useContext, useEffect, useState } from "react";
import { Link, useLocation } from "react-router-dom";
import api from "../../api/client";
import { COUNT_TTL, peekShared, sharedRead, subscribeRefresh } from "../../api/sharedRead";
import Icon from "./Icon";
import ReqChip from "./ReqChip";
import useCameFrom, { rememberTitle, smartCrumbs } from "../../hooks/useCameFrom";

/**
 * The logged-in user's unread notification count for the bell. One shared read for the whole app (api/sharedRead.js):
 * the same number is reused across pages and refreshed at most once a minute, when the window gets focus back, and
 * after a successful change (marking a notification as read, ...). Not on every page change.
 * Skipped (returns `given`) when the page already passes `unread` itself.
 */
const UNREAD_KEY = "unread-count";
const readUnread = (force) =>
  sharedRead(UNREAD_KEY, () => api.get("/notifications/unread-count").then(({ data }) => data.unreadCount ?? 0), { ttl: COUNT_TTL, force });
function useUnreadCount(given, enabled) {
  const [count, setCount] = useState(() => peekShared(UNREAD_KEY)?.value ?? 0);
  const fetchIt = enabled && given === undefined;
  useEffect(() => {
    if (!fetchIt) return undefined;
    let alive = true;
    const run = (force) =>
      readUnread(force)
        .then((n) => alive && setCount(n))
        .catch(() => {}); // the bell still works without the dot
    run(false);
    const off = subscribeRefresh(run);
    return () => {
      alive = false;
      off();
    };
  }, [fetchIt]);
  return given ?? count;
}

/**
 * Top of every signed-in page: breadcrumbs (detail pages only), 24px title (`req` is accepted but not shown),
 * optional subtitle, page actions (primary action rightmost) and the notification bell.
 * The bell shows a dot when the user has unread notifications: pass `unread` to control it, otherwise it is
 * fetched automatically.
 * breadcrumbs: [{ label: "Students", to: "/students" }, { label: "Nour Adel" }]
 * The first breadcrumb follows where the user came from (hooks/useCameFrom.js): opened from a request, it reads
 * "Slot changes › Nour Adel" and leads back to that request; opened from the list, it keeps the list's filters.
 * titleAside (optional): small chips shown on the title's line, after the h1. className: extra class on the header.
 */
/**
 * Something the app shell puts in every page header, just before the bell (today: the "Hey Slotify" button, given by
 * assistant/AssistantFrame.jsx). Only headers that show the bell show it, so a section's own header never repeats it.
 */
export const PageHeaderExtraContext = createContext(null);

/** That same thing, for a page that draws its own bell (the home pages, the triage lists): put <PageHeaderExtra /> before it. */
export function PageHeaderExtra() {
  return useContext(PageHeaderExtraContext);
}

export default function PageHeader({ title, subtitle, req, breadcrumbs, actions, titleAside, className, unread: unreadProp, notificationsTo = "/notifications", showBell = true }) {
  const unread = useUnreadCount(unreadProp, showBell);
  const extra = useContext(PageHeaderExtraContext);
  const location = useLocation();
  const from = useCameFrom();
  const crumbs = smartCrumbs(breadcrumbs, from, location.pathname);
  // This page's name, for the breadcrumb of the next page opened from here ("Ali Ashraf · Academic history").
  // Headers without breadcrumbs only name the page if nothing else did (an embedded section header must not win).
  const n = breadcrumbs?.length ?? 0;
  const pageName = n >= 3 ? `${breadcrumbs[n - 2].label} · ${breadcrumbs[n - 1].label}` : n ? breadcrumbs[n - 1].label : typeof title === "string" ? title : null;
  useEffect(() => {
    if (pageName && (n > 0 || !document.querySelector(".ot-crumbs"))) rememberTitle(location.key, pageName);
  }, [location.key, pageName, n]);
  return (
    <header className={className ? `ot-pagehead ${className}` : "ot-pagehead"}>
      <div style={{ display: "flex", flexDirection: "column", gap: 3 }}>
        {crumbs?.length > 0 && (
          <nav className="ot-crumbs" aria-label="Breadcrumb">
            {crumbs.map((b, i) => (
              <Fragment key={b.label}>
                {i > 0 && <Icon name="chevRight" size={12} />}
                {b.to ? <Link to={b.to}>{b.label}</Link> : <span aria-current="page">{b.label}</span>}
              </Fragment>
            ))}
          </nav>
        )}
        <div style={{ display: "flex", alignItems: "center", gap: 10, flexWrap: titleAside ? "wrap" : undefined }}>
          <h1 className="ot-pagehead__title">{title}</h1>
          {req && <ReqChip req={req} />}
          {titleAside}
        </div>
        {subtitle && <div className="ot-pagehead__sub">{subtitle}</div>}
      </div>
      <div className="ot-pagehead__actions">
        {actions}
        {showBell && extra}
        {showBell && (
          <Link to={notificationsTo} className="ot-bell" aria-label={unread ? `Notifications, ${unread} unread` : "Notifications"}>
            <Icon name="bell" size={17} />
            {unread > 0 && <span className="ot-bell__dot" />}
          </Link>
        )}
      </div>
    </header>
  );
}
