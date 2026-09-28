// Example app wiring: router + ToastProvider + AppShell + Sidebar.
// Copy the structure into your real App.jsx.
import { BrowserRouter, Routes, Route, Navigate, useParams } from "react-router-dom";
import { AppShell, Sidebar, ToastProvider, PageHeader, Card, CardHeader, Note } from "../components/ui";
import { ROLES } from "../config/navigation";
import StudentsPageExample from "./StudentsPageExample";
import ComponentGallery from "./ComponentGallery";

const user = { name: "Hana Youssef", role: ROLES.COORDINATOR };

function Placeholder({ title }) {
  return (
    <>
      <PageHeader title={title} />
      <Card>
        <CardHeader title="Not built yet" icon="info" />
        <Note>This page belongs to a teammate's module.</Note>
      </Card>
    </>
  );
}

function StudentDetailsPlaceholder() {
  const { id } = useParams();
  return (
    <>
      <PageHeader title="Student Details" req="9 · 10 · 14" breadcrumbs={[{ label: "Students", to: "/students" }, { label: id }]} />
      <Card>
        <CardHeader title={`Student ${id}`} icon="user" />
        <Note>Row clicks in the Students table open this page (Req 9).</Note>
      </Card>
    </>
  );
}

export default function ExampleApp() {
  return (
    <BrowserRouter>
      <ToastProvider>
        <Routes>
          <Route
            element={
              <AppShell sidebar={<Sidebar role={user.role} user={user} badges={{ notifications: 2 }} onLogout={() => alert("Log out")} />} />
            }
          >
            <Route path="/students" element={<StudentsPageExample />} />
            <Route path="/students/:id" element={<StudentDetailsPlaceholder />} />
            <Route path="/advisors" element={<ComponentGallery />} />
            <Route path="/templates" element={<Placeholder title="Schedule Templates" />} />
            <Route path="/notifications" element={<Placeholder title="Notifications" />} />
            <Route path="/profile" element={<Placeholder title="My Profile" />} />
            <Route path="*" element={<Navigate to="/students" replace />} />
          </Route>
        </Routes>
      </ToastProvider>
    </BrowserRouter>
  );
}
