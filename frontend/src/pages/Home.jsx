import { useAuth } from '../context/AuthContext';
import { PageHeader, Card, EmptyState } from '../components/ui';

export default function Home() {
  const { user } = useAuth();
  return (
    <>
      <PageHeader title={`Welcome, ${user?.fullName ?? ''}`} />
      <Card>
        <EmptyState icon="home" title="Use the menu on the left to get started." />
      </Card>
    </>
  );
}
