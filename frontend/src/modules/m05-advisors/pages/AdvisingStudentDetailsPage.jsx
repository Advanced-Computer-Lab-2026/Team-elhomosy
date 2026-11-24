import { Navigate, useParams } from 'react-router-dom';
import { useAuth } from '../../../context/AuthContext';
import AdvisingStudentView from '../components/AdvisingStudentView';

/**
 * MODULE 5 (req 53): an advising student's advising details. ANY advisor may open ANY advising student.
 * Its own layout (AdvisingStudentView): status + last update in the header; the blocking step, the student and
 * academic-standing lists (advisor history in a pop-up) and the weekly schedule (req 31) in one card.
 * Coordinators use /students/:id (Module 4's StudentDetailsView, unchanged), so old links are redirected there.
 */
export default function AdvisingStudentDetailsPage() {
  const { id } = useParams();
  const { user } = useAuth();
  if (user?.role === 'coordinator') return <Navigate replace to={`/students/${id}`} />;
  return <AdvisingStudentView key={id} id={id} />;
}
