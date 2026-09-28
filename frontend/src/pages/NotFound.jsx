import { Link } from 'react-router-dom';
import { Card, EmptyState, Button } from '../components/ui';

export default function NotFound() {
  return (
    <div style={{ padding: 'var(--space-8)' }}>
      <Card>
        <EmptyState
          icon="search"
          title="Page not found"
          action={
            <Button as={Link} to="/" size="sm" icon="arrowLeft">
              Back to home
            </Button>
          }
        />
      </Card>
    </div>
  );
}
