import { Outlet } from "react-router-dom";

/**
 * Page frame for every signed-in route: sidebar on the left, main column on the right.
 * Use it as a React Router layout route so every page gets the same spacing:
 *
 * <Route element={<AppShell sidebar={<Sidebar role={user.role} user={user} onLogout={logout} />} />}>
 *   <Route path="/students" element={<StudentsPage />} />
 * </Route>
 *
 * Each page then starts with <PageHeader … /> followed by its content.
 * Pass children instead of using <Outlet /> if you are not nesting routes.
 */
export default function AppShell({ sidebar, children }) {
  return (
    <div className="ot-shell">
      {sidebar}
      <main className="ot-shell__main" id="main">
        {children ?? <Outlet />}
      </main>
    </div>
  );
}
