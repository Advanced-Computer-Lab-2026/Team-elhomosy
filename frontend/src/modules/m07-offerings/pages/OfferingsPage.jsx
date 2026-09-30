import { useState } from 'react';
import { PageHeader } from '../../../components/ui';
import OfferingsList from '../components/OfferingsList';
import OfferingDetail from '../components/OfferingDetail';

/**
 * MODULE 7: Course offerings (reqs 22, 23, 25, 26, 27), admin only.
 * Master-detail layout from the wireframe: the list of offerings on the left,
 * the selected offering with its groups on the right.
 */
export default function OfferingsPage() {
  const [selectedId, setSelectedId] = useState(null);

  return (
    <>
      <PageHeader
        title="Course offerings"
        subtitle="Turn catalogue courses into real classes for a term: groups, times, rooms and seats."
      />

      <div style={{ display: 'grid', gridTemplateColumns: 'minmax(0, 2fr) minmax(0, 3fr)', gap: 'var(--space-4)', alignItems: 'start' }}>
        <OfferingsList selectedId={selectedId} onSelect={setSelectedId} />
        <OfferingDetail offeringId={selectedId} />
      </div>
    </>
  );
}
