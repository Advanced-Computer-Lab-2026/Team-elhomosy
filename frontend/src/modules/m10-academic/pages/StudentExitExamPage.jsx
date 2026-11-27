import { Navigate, useLocation } from "react-router-dom";

/**
 * MODULE 10: the exit exam is part of the Graduation plan page now. Old links and notifications
 * (/advising-students/:id/exit-exam, /students/:id/exit-exam) land there.
 */
export default function StudentExitExamPage() {
  const { pathname, search } = useLocation();
  return <Navigate replace to={`${pathname.replace(/\/exit-exam$/, "/graduation-plan")}${search}`} />;
}
