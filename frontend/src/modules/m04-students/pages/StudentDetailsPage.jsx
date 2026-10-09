import { useParams } from 'react-router-dom';
import StudentDetailsView from '../components/StudentDetailsView';
import { fetchStudent } from '../api';

const LIST = { label: 'Students', to: '/students' };

/**
 * MODULE 4 (req 9): a student opened from the Students list (Coordinator, Administrator). Normal and advising
 * students share one page; see components/StudentDetailsView.jsx.
 */
export default function StudentDetailsPage() {
  const { id } = useParams();
  return <StudentDetailsView id={id} load={fetchStudent} list={LIST} />;
}
