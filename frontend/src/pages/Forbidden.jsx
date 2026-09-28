import { Link } from 'react-router-dom';
import { PageHeader, Card, EmptyState, Button } from '../components/ui';

export default function Forbidden() {
  return (
    <>
      <PageHeader title="No access" />
      <Card>
        <EmptyState
          icon="lock"
          title="Your account doesn't have permission to open this page."
          action={
            <Button as={Link} to="/" size="sm" icon="arrowLeft">
              Back to home
            </Button>
          }
        />
      </Card>
    </>
  );
}
