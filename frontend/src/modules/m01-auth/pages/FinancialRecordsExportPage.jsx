import { Navigate, useLocation } from 'react-router-dom';

/**
 * MODULE 1 (req 127): the export now lives on the Financial records page ("Export N records (CSV)" in its
 * header, using the same search and filters), so this old link goes there and keeps its filters.
 */
export default function FinancialRecordsExportPage() {
  const { search } = useLocation();
  return <Navigate to={`/financial-records${search}`} replace />;
}
