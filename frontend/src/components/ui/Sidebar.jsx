import { useEffect, useState } from "react";
import { Link, useLocation } from "react-router-dom";
import Icon from "./Icon";
import Avatar from "./Avatar";
import useControllable from "../../hooks/useControllable";
import cx from "./cx";
import { NAV_BY_ROLE } from "../../config/navigation";
import { COUNT_TTL, loaderKey, sharedRead, subscribeRefresh } from "../../api/sharedRead";
import { Skeleton } from "./Skeleton";

const STORAGE_KEY = "ot-sidebar-collapsed";
// A sidebar click starts a fresh trail: the page shows its own breadcrumbs, not "back to" the last page.
const NAV_STATE = { nav: true };
const GROUPS_KEY = "ot-sidebar-open-groups";
const readOpenGroups = () => {
  try {
    return JSON.parse(localStorage.getItem(GROUPS_KEY) ?? "[]");
  } catch {
    return [];
  }
};

// The icon shown on each dropdown section of the sidebar
const SECTION_ICONS = {
  Overview: "home",
  "Term Setup": "calendar",
  People: "users",
  Students: "users",
  Decisions: "checkCircle",
  Requests: "inArrow",
  Scheduling: "grid",
  Reminders: "bell",
  Records: "file",
  "My Schedule": "calendar",
  Academics: "file",
  Payments: "wallet",
};

/** The flat nav list as groups: [{ section, items }]. Items before any section form a group without a header. */
function toGroups(navItems) {
  const groups = [];
  navItems.forEach((item) => {
    if (item.section) groups.push({ section: item.section, items: [] });
    else {
      if (!groups.length) groups.push({ section: null, items: [] });
      groups[groups.length - 1].items.push(item);
    }
  });
  return groups;
}
const readStored = () => {
  try {
    return localStorage.getItem(STORAGE_KEY) === "1";
  } catch {
    return false;
  }
};

/**
 * Light navigation rail (config/navigation.js): every page is one item, grouped under sections.
 * Each section is a dropdown (like the GUC CMS): click it to show its pages, click a page to open it. A section with
 * one page shows that page directly. The section of the current page opens by itself; which sections are open is
 * remembered. A closed section shows the total of its items' count bubbles.
 * An item is active on its own path, its sub-pages and any `match` paths; items with `count` show a bubble.
 * Collapse button at the top; collapsed = 72px icon rail (remembered).
 * Your name and email at the bottom open your profile (Req 4); Log out (Req 3) is the icon next to it.
 */
export default function Sidebar({ role, items, user, onLogout, brand = "Scheduler", collapsed, onToggle, badges = {}, profileTo = "/profile" }) {
  const [isCollapsed, setCollapsed] = useControllable(collapsed, readStored(), onToggle);
  const navItems = items ?? NAV_BY_ROLE[role] ?? [];
  const { pathname } = useLocation();
  const [counts, setCounts] = useState({});
  const [openGroups, setOpenGroups] = useState(readOpenGroups);

  useEffect(() => {
    try {
      localStorage.setItem(STORAGE_KEY, isCollapsed ? "1" : "0");
    } catch {
      /* storage unavailable */
    }
  }, [isCollapsed]);

  // Counts: read once when the sidebar appears, then at most once a minute, when the window gets focus back, and shortly
  // after any successful change (api/sharedRead.js). Items that use the same loader share one request. Not on every route change.
  const who = user?.email ?? "";
  useEffect(() => {
    let alive = true;
    setCounts({});
    const run = (force) =>
      navItems
        .filter((i) => i.count)
        .forEach((i) =>
          sharedRead(`nav:${who}:${role}:${loaderKey(i.count)}`, i.count, { ttl: COUNT_TTL, force })
            .then((n) => alive && setCounts((c) => (c[i.id] === n ? c : { ...c, [i.id]: n })))
            .catch(() => {})
        );
    run(false);
    const off = subscribeRefresh(run);
    return () => {
      alive = false;
      off();
    };
    // navItems only change with the role
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [role, who]);

  const under = (path) => pathname === path || pathname.startsWith(`${path}/`);
  const isActive = (item) => (item.end ? pathname === item.to : under(item.to) || (item.match ?? []).some(under));
  // The longest matching item wins, so /advising-students/x/... does not also light up a shorter one
  const activeId = navItems
    .filter((i) => i.to && isActive(i))
    .sort((a, b) => b.to.length - a.to.length)[0]?.id;

  const groups = toGroups(navItems);
  const activeSection = groups.find((g) => g.items.some((i) => i.id === activeId))?.section;

  // The current page's section opens by itself (also when arriving from a link or a notification)
  useEffect(() => {
    if (activeSection && !openGroups.includes(activeSection)) setOpenGroups((open) => [...open, activeSection]);
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [activeSection]);
  useEffect(() => {
    try {
      localStorage.setItem(GROUPS_KEY, JSON.stringify(openGroups));
    } catch {
      /* storage unavailable */
    }
  }, [openGroups]);
  const toggleGroup = (section) =>
    setOpenGroups((open) => (open.includes(section) ? open.filter((x) => x !== section) : [...open, section]));

  const badgeOf = (item) => badges[item.id] ?? counts[item.id] ?? item.badge;
  const renderItem = (item) => {
    const badge = badgeOf(item);
    return (
      <Link
        key={item.id}
        to={item.to}
        state={NAV_STATE}
        aria-current={item.id === activeId ? "page" : undefined}
        className="ot-nav__item"
        title={isCollapsed ? item.label : undefined}
        aria-label={isCollapsed ? item.label : undefined}
      >
        <Icon name={item.icon} size={17} />
        {!isCollapsed && <span>{item.label}</span>}
        {!isCollapsed && badge > 0 && <span className="ot-nav__badge">{badge}</span>}
      </Link>
    );
  };

  const toggle = (
    <button
      type="button"
      className="ot-sidebar__toggle"
      aria-label={isCollapsed ? "Expand sidebar" : "Collapse sidebar"}
      aria-expanded={!isCollapsed}
      onClick={() => setCollapsed(!isCollapsed)}
    >
      <Icon name={isCollapsed ? "panelOpen" : "panel"} size={17} />
    </button>
  );
  const logo = (
    <span className="ot-sidebar__logo" aria-hidden="true">
      <img src="/slotify-icon.svg" alt="" width="34" height="34" />
    </span>
  );

  return (
    <nav className={cx("ot-sidebar", isCollapsed && "ot-sidebar--collapsed")} aria-label="Main">
      <div className="ot-sidebar__top">
        {isCollapsed ? (
          <>
            {toggle}
            {logo}
          </>
        ) : (
          <>
            {logo}
            <span className="ot-sidebar__brand">
              {brand}
              {role && <small>{role}</small>}
            </span>
            {toggle}
          </>
        )}
      </div>


      <div className="ot-sidebar__nav">
        {isCollapsed
          ? navItems.filter((item) => !item.section).map(renderItem) // the icon rail: every page, no sections
          : groups.map((group) => {
              // no header, or a section with one page: show the page itself
              if (!group.section || group.items.length === 1) return group.items.map(renderItem);
              const open = openGroups.includes(group.section);
              const waiting = group.items.reduce((n, i) => n + (Number(badgeOf(i)) || 0), 0);
              const id = `ot-navgroup-${group.section.replace(/\W+/g, "-").toLowerCase()}`;
              return (
                <div key={group.section} className={cx("ot-navgroup", open && "is-open", group.section === activeSection && "has-active")}>
                  <button type="button" className="ot-navgroup__head" aria-expanded={open} aria-controls={id} onClick={() => toggleGroup(group.section)}>
                    <Icon name={SECTION_ICONS[group.section] ?? "layers"} size={17} />
                    <span>{group.section}</span>
                    {!open && waiting > 0 && <span className="ot-nav__badge ot-nav__badge--alert">{waiting}</span>}
                    <Icon name="chevDown" size={15} className="ot-navgroup__chev" />
                  </button>
                  {open && (
                    <div className="ot-navgroup__items" id={id}>
                      {group.items.map(renderItem)}
                    </div>
                  )}
                </div>
              );
            })}
      </div>

      {user && (
        <div className="ot-sidebar__user">
          <Link
            to={profileTo}
            state={NAV_STATE}
            aria-label="My profile"
            title="My profile"
            style={{ display: "flex", alignItems: "center", gap: 10, flex: 1, minWidth: 0, textDecoration: "none", color: "inherit" }}
          >
            <Avatar name={user.name} size={34} brand />
            {!isCollapsed && (
              <div style={{ flex: 1, minWidth: 0, display: "flex", flexDirection: "column" }}>
                <span className="ot-sidebar__name">{user.name}</span>
                <span className="ot-sidebar__urole">{user.email ?? role}</span>
              </div>
            )}
          </Link>
          <button type="button" className="ot-sidebar__toggle" aria-label="Log out" title="Log out" onClick={onLogout}>
            <Icon name="logout" size={17} />
          </button>
        </div>
      )}
    </nav>
  );
}

/**
 * The sidebar while the session is being checked (/auth/me): the frame, the brand place and grey item blocks.
 * No items from any earlier session, so a stale role can never show the wrong navigation.
 */
export function SidebarSkeleton() {
  const collapsed = readStored();
  return (
    <nav className={cx("ot-sidebar", "ot-sidebar--skeleton", collapsed && "ot-sidebar--collapsed")} aria-label="Main" aria-busy="true">
      <div className="ot-sidebar__top">
        <Skeleton width={34} height={34} radius="var(--radius-control)" />
        {!collapsed && <Skeleton width={110} height={14} />}
      </div>
      <div className="ot-sidebar__nav">
        {Array.from({ length: 9 }, (_, i) => (
          <div key={i} className="ot-nav__skel">
            <Skeleton width={17} height={17} radius="var(--radius-xs)" />
            {!collapsed && <Skeleton width={`${72 - ((i * 11) % 30)}%`} height={12} />}
          </div>
        ))}
      </div>
    </nav>
  );
}
