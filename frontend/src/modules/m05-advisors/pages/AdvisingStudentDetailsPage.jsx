import { useParams } from 'react-router-dom';
import AdvisingStudentView from '../components/AdvisingStudentView';

/**
 * MODULE 5 (req 53): an advising student's advising details. ANY advisor may open ANY advising student.
 * Its own layout (AdvisingStudentView): status + last update in the header; the blocking step, the student and
 * academic-standing lists (advisor history in a pop-up) and the weekly schedule (req 31) in one card.
 * Advisors AND the Coordinator (the same page; the Coordinator also gets Assign / Reassign advisor and the processing
 * history). /students/:id (Module 4) still shows every student for the Coordinator and the Administrator.
 */
export default function AdvisingStudentDetailsPage() {
  const { id } = useParams();
  return <AdvisingStudentView key={id} id={id} />;
}
