import { Navigate, useParams } from 'react-router-dom';
import { useAuth } from '../../../context/AuthContext';
import StudentDetailsView from '../../m04-students/components/StudentDetailsView';
import { fetchAdvisingStudent } from '../api';

const LIST = { label: 'Advising students', to: '/advising-students' };

/**
 * MODULE 5 (req 53): an advising student's advising details. ANY advisor may open ANY advising student.
 * Same page as the Coordinator's student details (Module 4's StudentDetailsView): advising info + workflow status,
 * academic data, weekly schedule (req 31) and the advisor history kept by req 14.
 * Coordinators use /students/:id now (their Students page lists every student), so old links are redirected there.
 */
export default function AdvisingStudentDetailsPage() {
  const { id } = useParams();
  const { user } = useAuth();
  if (user?.role === 'coordinator') return <Navigate replace to={`/students/${id}`} />;
  return <StudentDetailsView id={id} load={fetchAdvisingStudent} list={LIST} />;
}
