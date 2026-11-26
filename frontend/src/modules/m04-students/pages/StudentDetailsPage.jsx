import { useCallback, useState } from "react";
import { Navigate, useLocation, useParams } from "react-router-dom";
import { useAuth } from "../../../context/AuthContext";
import StudentDetailsView from "../components/StudentDetailsView";
import { fetchStudent } from "../api";


/**
 * MODULE 4 (req 9): a student opened from the Students list (Coordinator, Administrator). Normal and advising
 * students share one page; see components/StudentDetailsView.jsx.
 * For the Coordinator an ADVISING student always opens the advising details page (/advising-students/:id), the same
 * page the Students list opens, so a link from a request (slot change, removal, extra hours...) looks the same.
 */
export default function StudentDetailsPage() {
  const { id } = useParams();
  const { user } = useAuth();
  const location = useLocation();
  const [toAdvising, setToAdvising] = useState(false);
  // the list's sidebar name: "All students" (Coordinator), "Students" (Administrator)
  const list = { label: user?.role === "coordinator" ? "All students" : "Students", to: "/students" };

  const load = useCallback(
    async (studentId) => {
      const data = await fetchStudent(studentId);
      if (user?.role === "coordinator" && data?.student?.studentType === "advising") setToAdvising(true);
      return data;
    },
    [user?.role],
  );

  if (toAdvising) return <Navigate to={`/advising-students/${id}`} replace state={location.state} />;
  return <StudentDetailsView id={id} load={load} list={list} />;
}
