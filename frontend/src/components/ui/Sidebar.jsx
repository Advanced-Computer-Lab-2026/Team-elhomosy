import { useEffect, useState } from "react";
import { Link, useLocation } from "react-router-dom";
import Icon from "./Icon";
import Avatar from "./Avatar";
import Badge from "./Badge";
import useControllable from "../../hooks/useControllable";
import cx from "./cx";
import api from "../../api/client";
import { NAV_BY_ROLE } from "../../config/navigation";

const STORAGE_KEY = "ot-sidebar-collapsed";
const readStored = () => {
  try {
    return localStorage.getItem(STORAGE_KEY) === "1";
  } catch {
    return false;
  }
};

const shortDate = (d) => new Date(d).toLocaleDateString("en-GB", { day: "numeric", month: "short" });

/** The current term and its advising deadline, under the brand (links to nothing when there is no current term). */
function TermCard() {
  const [info, setInfo] = useState(null);
  useEffect(() => {
    let alive = true;
    api
      .get("/catalogue/terms/current")
      .then(({ data }) => alive && setInfo(data))
      .catch(() => {}); // the sidebar works without it
    return () => {
      alive = false;
    };
  }, []);
  const term = info?.term;
  if (!term) return null;
  const open = info.advisingOpen;
  return (
    <div className="ot-sidebar__term">
      <div style={{ minWidth: 0 }}>
        <b>{`${term.season} ${term.academicYear}`}</b>
        <span>{info.advisingDeadline ? `Advising closes ${shortDate(info.advisingDeadline)}` : "No advising deadline"}</span>
      </div>
      <Badge tone={open ? "success" : "neutral"}>{open ? "Open" : "Closed"}</Badge>
    </div>
  );
}

/**
 * Light navigation rail (config/navigation.js): every page is one item, grouped under section headings.
 * An item is active on its own path, its sub-pages and any `match` paths; items with `count` show a bubble.
 * Collapse button at the top; collapsed = 72px icon rail (remembered).
 * Your name and email at the bottom open your profile (Req 4); Log out (Req 3) is the icon next to it.
 */
export default function Sidebar({ role, items, user, onLogout, brand = "Scheduler", collapsed, onToggle, badges = {}, profileTo = "/profile" }) {
  const [isCollapsed, setCollapsed] = useControllable(collapsed, readStored(), onToggle);
  const navItems = items ?? NAV_BY_ROLE[role] ?? [];
  const { pathname } = useLocation();
  const [counts, setCounts] = useState({});

  useEffect(() => {
    try {
      localStorage.setItem(STORAGE_KEY, isCollapsed ? "1" : "0");
    } catch {
      /* storage unavailable */
    }
  }, [isCollapsed]);

  // Counts refresh on every page change, so a decision lowers its bubble right away.
  useEffect(() => {
    let alive = true;
    navItems
      .filter((i) => i.count)
      .forEach((i) =>
        i
          .count()
          .then((n) => alive && setCounts((c) => ({ ...c, [i.id]: n })))
          .catch(() => {})
      );
    return () => {
      alive = false;
    };
    // navItems only change with the role
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [role, pathname]);

  const under = (path) => pathname === path || pathname.startsWith(`${path}/`);
  const isActive = (item) => (item.end ? pathname === item.to : under(item.to) || (item.match ?? []).some(under));
  // The longest matching item wins, so /advising-students/x/... does not also light up a shorter one
  const activeId = navItems
    .filter((i) => i.to && isActive(i))
    .sort((a, b) => b.to.length - a.to.length)[0]?.id;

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
      <Icon name="calendar" size={18} strokeWidth={2.2} />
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

      {!isCollapsed && <TermCard />}

      <div className="ot-sidebar__nav">
        {navItems.map((item, idx) => {
          if (item.section) {
            return isCollapsed ? null : (
              <div key={`s-${item.section}`} className="ot-sidebar__section" style={idx === 0 ? { paddingTop: 6 } : undefined}>
                {item.section}
              </div>
            );
          }
          const badge = badges[item.id] ?? counts[item.id] ?? item.badge;
          return (
            <Link
              key={item.id}
              to={item.to}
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
        })}
      </div>

      {user && (
        <div className="ot-sidebar__user">
          <Link
            to={profileTo}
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
