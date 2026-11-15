import { useEffect } from "react";
import { NavLink } from "react-router-dom";
import Icon from "./Icon";
import Avatar from "./Avatar";
import useControllable from "../../hooks/useControllable";
import cx from "./cx";
import { NAV_BY_ROLE } from "../../config/navigation";

const STORAGE_KEY = "ot-sidebar-collapsed";
const readStored = () => {
  try {
    return localStorage.getItem(STORAGE_KEY) === "1";
  } catch {
    return false;
  }
};

/**
 * Dark teal navigation rail. Collapse button at the top; collapsed = 72px icon rail (remembered).
 * Items come from config/navigation.js by role, or pass `items` yourself.
 * Active item is detected automatically from the URL (React Router NavLink).
 * Log out (Req 3) is the icon next to the user's name.
 */
export default function Sidebar({ role, items, user, onLogout, brand = "Scheduler", collapsed, onToggle, badges = {} }) {
  const [isCollapsed, setCollapsed] = useControllable(collapsed, readStored(), onToggle);
  const navItems = items ?? NAV_BY_ROLE[role] ?? [];

  useEffect(() => {
    try {
      localStorage.setItem(STORAGE_KEY, isCollapsed ? "1" : "0");
    } catch {
      /* storage unavailable */
    }
  }, [isCollapsed]);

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
            <span className="ot-sidebar__brand">{brand}</span>
            {toggle}
          </>
        )}
      </div>

      {!isCollapsed && role && <div className="ot-sidebar__role">{role}</div>}

      {navItems.map((item) => {
        const badge = badges[item.id] ?? item.badge;
        return (
          <NavLink
            key={item.id}
            to={item.to}
            end={item.end}
            className="ot-nav__item"
            title={isCollapsed ? item.label : undefined}
            aria-label={isCollapsed ? item.label : undefined}
          >
            <Icon name={item.icon} size={18} />
            {!isCollapsed && <span>{item.label}</span>}
            {!isCollapsed && badge > 0 && <span className="ot-nav__badge">{badge}</span>}
          </NavLink>
        );
      })}

      {user && (
        <div className="ot-sidebar__user">
          <Avatar name={user.name} size={34} brand />
          {!isCollapsed && (
            <div style={{ flex: 1, minWidth: 0, display: "flex", flexDirection: "column" }}>
              <span className="ot-sidebar__name">{user.name}</span>
              <span className="ot-sidebar__urole">{role}</span>
            </div>
          )}
          <button type="button" className="ot-sidebar__toggle" aria-label="Log out" title="Log out" onClick={onLogout}>
            <Icon name="logout" size={17} />
          </button>
        </div>
      )}
    </nav>
  );
}
