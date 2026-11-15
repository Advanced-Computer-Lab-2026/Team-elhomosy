import { useEffect, useState } from "react";
import { Outlet, useLocation } from "react-router-dom";
import Icon from "./Icon";
import cx from "./cx";

/**
 * Page frame for every signed-in route: sidebar on the left, main column on the right.
 * On phones and small tablets (860px and narrower) the sidebar becomes a slide-in menu opened from a top bar,
 * so pages get the full screen width.
 *
 * <Route element={<AppShell sidebar={<Sidebar role={user.role} user={user} onLogout={logout} />} />}>
 *   <Route path="/students" element={<StudentsPage />} />
 * </Route>
 *
 * Each page then starts with <PageHeader … /> followed by its content.
 * Pass children instead of using <Outlet /> if you are not nesting routes.
 */
export default function AppShell({ sidebar, brand = "GUC Scheduling", children }) {
  const [menuOpen, setMenuOpen] = useState(false);
  const { pathname } = useLocation();

  // Opening a page from the menu closes it
  useEffect(() => setMenuOpen(false), [pathname]);

  return (
    <div className="ot-shell">
      <div className={cx("ot-shell__nav", menuOpen && "ot-shell__nav--open")}>{sidebar}</div>
      <div className={cx("ot-shell__scrim", menuOpen && "ot-shell__scrim--open")} onClick={() => setMenuOpen(false)} aria-hidden="true" />
      <div className="ot-shell__body">
        <header className="ot-topbar">
          <span className="ot-sidebar__logo" aria-hidden="true">
            <Icon name="calendar" size={18} strokeWidth={2.2} />
          </span>
          <span className="ot-topbar__brand">{brand}</span>
          <button type="button" className="ot-sidebar__toggle" aria-label="Open menu" aria-expanded={menuOpen} onClick={() => setMenuOpen(true)}>
            <Icon name="menu" size={18} />
          </button>
        </header>
        <main className="ot-shell__main" id="main">
          {children ?? <Outlet />}
        </main>
      </div>
    </div>
  );
}
