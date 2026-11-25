import { useParams } from "react-router-dom";
import { useAuth } from "../../../context/AuthContext";
import StudentDetailsView from "../components/StudentDetailsView";
import { fetchStudent } from "../api";


/**
 * MODULE 4 (req 9): a student opened from the Students list (Coordinator, Administrator). Normal and advising
 * students share one page; see components/StudentDetailsView.jsx.
 */
export default function StudentDetailsPage() {
  const { id } = useParams();
  const { user } = useAuth();
  // the list's sidebar name: "All students" (Coordinator), "Students" (Administrator)
  const list = { label: user?.role === "coordinator" ? "All students" : "Students", to: "/students" };
  return <StudentDetailsView id={id} load={fetchStudent} list={list} />;
}
