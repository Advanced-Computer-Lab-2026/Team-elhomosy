import { Navigate, useParams } from 'react-router-dom';

/**
 * MODULE 9 (req 68): a removal request's own link. Requests now open inside the split triage list
 * (RemovalRequestsPage), so /removal-requests/:id goes there with that request open.
 */
export default function RemovalRequestDetailsPage() {
  const { id } = useParams();
  return <Navigate to={`/removal-requests?open=${encodeURIComponent(id)}`} replace />;
}
