import { useCallback, useState } from 'react';
import { PageHeader, Button } from '../../../components/ui';
import OfferingsList from '../components/OfferingsList';
import OfferingDetail from '../components/OfferingDetail';
import NewOfferingDrawer from '../components/NewOfferingDrawer';

/**
 * MODULE 7: Course offerings (reqs 22, 23, 25, 26, 27), admin only.
 * Master-detail layout from the wireframe: the list of offerings on the left,
 * the selected offering with its groups on the right.
 */
export default function OfferingsPage() {
  const [selectedId, setSelectedId] = useState(null);
  const [listKey, setListKey] = useState(0); // bump it to make the list reload
  const [detailKey, setDetailKey] = useState(0); // bump it to make the right panel reload
  const [creating, setCreating] = useState(false);

  const refreshList = useCallback(() => setListKey((k) => k + 1), []);
  const refreshDetail = useCallback(() => setDetailKey((k) => k + 1), []);

  return (
    <>
      <PageHeader
        title="Course offerings"
        subtitle="Turn catalogue courses into real classes for a term: groups, times, rooms and seats."
        actions={
          <Button variant="primary" icon="plus" onClick={() => setCreating(true)}>
            New offering
          </Button>
        }
      />

      <div style={{ display: 'grid', gridTemplateColumns: 'minmax(0, 2fr) minmax(0, 3fr)', gap: 'var(--space-4)', alignItems: 'start' }}>
        <OfferingsList selectedId={selectedId} onSelect={setSelectedId} refreshKey={listKey} onPublished={refreshDetail} />
        <OfferingDetail
          offeringId={selectedId}
          refreshKey={detailKey}
          onChanged={refreshList}
          onDeleted={() => {
            setSelectedId(null); // the list then opens its first offering by itself
            refreshList();
          }}
        />
      </div>

      <NewOfferingDrawer
        open={creating}
        onClose={() => setCreating(false)}
        onCreated={(offering) => {
          setSelectedId(offering._id); // open the new offering on the right, ready for its groups
          refreshList();
        }}
      />
    </>
  );
}