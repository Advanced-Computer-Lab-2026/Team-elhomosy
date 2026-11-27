import { Navigate, useParams } from 'react-router-dom';

/**
 * MODULE 4 (req 101): a financial record's own link. Records now open next to the list on the Financial records
 * page, so /financial-records/:id goes there with that record open.
 */
export default function FinancialRecordDetailsPage() {
  const { id } = useParams();
  return <Navigate to={`/financial-records?open=${encodeURIComponent(id)}`} replace />;
}
