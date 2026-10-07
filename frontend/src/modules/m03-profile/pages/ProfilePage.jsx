import { useAuth, hasRole } from '../../../context/AuthContext';
import { PageHeader, Card, CardHeader, Note } from '../../../components/ui';
import AssignedAdvisorCard from '../components/AssignedAdvisorCard';

export default function ProfilePage() {
  const { user } = useAuth();
  const isAdvisingStudent = hasRole(user, ['advising_student']);

  return (
    <>
      <PageHeader title="My profile" req={isAdvisingStudent ? '4, 15' : '4'} />
      <div className="ot-col">
        {/* TODO req 4: replace this card with the real profile details */}
        <Card>
          <CardHeader title="Profile details" icon="info" req="4" />
          <Note>Module 3 · requirement 4. Not built yet.</Note>
        </Card>
        {isAdvisingStudent && <AssignedAdvisorCard />}
      </div>
    </>
  );
}
