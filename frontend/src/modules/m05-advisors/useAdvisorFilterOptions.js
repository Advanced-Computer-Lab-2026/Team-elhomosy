import { useEffect, useState } from 'react';
import { fetchAdvisors } from './api';

/**
 * Options for the "Advisor" filter chip (req 52):
 *   "Me (my assigned students)"  (only when the viewer is an advisor; the backend maps 'me' to the logged-in user)
 *   "Unassigned"
 *   every advisor in the advising system
 */
export default function useAdvisorFilterOptions({ includeMe }) {
  const [advisors, setAdvisors] = useState([]);

  useEffect(() => {
    let cancelled = false;
    fetchAdvisors({ inSystem: 'true', limit: 100 })
      .then(({ items }) => !cancelled && setAdvisors(items))
      .catch(() => !cancelled && setAdvisors([])); // the chip still offers Me / Unassigned
    return () => {
      cancelled = true;
    };
  }, []);

  return [
    ...(includeMe ? [{ value: 'me', label: 'Me (my assigned students)' }] : []),
    { value: 'none', label: 'Unassigned' },
    ...advisors.map((a) => ({ value: a._id, label: a.fullName })),
  ];
}
