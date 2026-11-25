import { Navigate, useParams } from 'react-router-dom';

/**
 * MODULE 5 (req 46): a request's own link. Requests now open inside the split triage list
 * (SlotChangeRequestsPage), so /slot-change-requests/:id goes there with that request open.
 */
export default function SlotChangeRequestDetailsPage() {
  const { id } = useParams();
  return <Navigate to={`/slot-change-requests?open=${encodeURIComponent(id)}`} replace />;
}
