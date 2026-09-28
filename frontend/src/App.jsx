import { Routes, Route } from 'react-router-dom';
import AppLayout from './components/layout/AppLayout';
import ProtectedRoute from './components/ProtectedRoute';
import { moduleRoutes } from './modules/registry';
import Home from './pages/Home';
import Forbidden from './pages/Forbidden';
import NotFound from './pages/NotFound';
import ComponentGallery from './examples/ComponentGallery';

// Routes come from each module's routes.jsx - add pages there, not here.
export default function App() {
  const publicRoutes = moduleRoutes.filter((r) => r.public);
  const privateRoutes = moduleRoutes.filter((r) => !r.public);

  return (
    <Routes>
      {publicRoutes.map((r) => (
        <Route key={r.path} path={r.path} element={r.element} />
      ))}
      <Route
        element={
          <ProtectedRoute>
            <AppLayout />
          </ProtectedRoute>
        }
      >
        <Route index element={<Home />} />
        {privateRoutes.map((r) => (
          <Route key={r.path} path={r.path} element={<ProtectedRoute roles={r.roles}>{r.element}</ProtectedRoute>} />
        ))}
        <Route path="forbidden" element={<Forbidden />} />
        {/* DEV ONLY: every shared UI component on one page (see docs/UI_GUIDE.md) */}
        {import.meta.env.DEV && <Route path="ui-gallery" element={<ComponentGallery />} />}
      </Route>
      <Route path="*" element={<NotFound />} />
    </Routes>
  );
}
