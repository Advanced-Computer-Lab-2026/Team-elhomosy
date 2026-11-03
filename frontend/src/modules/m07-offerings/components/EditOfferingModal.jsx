import { useEffect, useState } from 'react';
import { Button, Alert, useToast } from '../../../components/ui';
import M7Modal from './M7Modal';
import { errorMessage } from '../../../api/client';
import { updateOffering } from '../api';
import { InstructorsField, EligibleGroupsField, withDraft } from './OfferingFields';

/**
 * MODULE 7, req 25: edit an offering's instructors and eligible groups.
 * The server checks that a new lecturer isn't already lecturing somewhere else at the same time.
 *
 *   <EditOfferingModal open={open} onClose={close} offering={offering} onSaved={(updated) => ...} />
 */
export default function EditOfferingModal({ open, onClose, offering, onSaved }) {
  const toast = useToast();
  const [instructors, setInstructors] = useState([]);
  const [instructorDraft, setInstructorDraft] = useState('');
  const [eligible, setEligible] = useState([]);
  const [saving, setSaving] = useState(false);
  const [error, setError] = useState('');

  // Every time the drawer opens: start from the offering as it is now.
  useEffect(() => {
    if (!open || !offering) return;
    setInstructors(offering.instructors ?? []);
    setInstructorDraft('');
    setEligible((offering.eligibleGroups ?? []).map(({ major, semester }) => ({ major, semester })));
    setError('');
  }, [open, offering]);

  const save = async () => {
    setSaving(true);
    setError('');
    try {
      const updated = await updateOffering(offering._id, { instructors: withDraft(instructors, instructorDraft), eligibleGroups: eligible });
      toast(`${offering.course.code} details saved`);
      onSaved?.(updated);
      onClose?.();
    } catch (err) {
      setError(errorMessage(err)); // e.g. "Timetable conflict: Dr. X already teaches ..."
    } finally {
      setSaving(false);
    }
  };

  return (
    <M7Modal
      width={640}
      open={open}
      onClose={onClose}
      title={offering ? `Edit ${offering.course.code}` : 'Edit offering'}
      description="Instructors and the groups of students who may take this course."
      footer={
        <>
          <Button variant="ghost" onClick={onClose}>
            Cancel
          </Button>
          <Button variant="primary" icon="check" loading={saving} onClick={save}>
            Save changes
          </Button>
        </>
      }
    >
      {error && <Alert tone="danger">{error}</Alert>}
      <InstructorsField value={instructors} onChange={setInstructors} draft={instructorDraft} onDraftChange={setInstructorDraft} />
      <EligibleGroupsField value={eligible} onChange={setEligible} emptyHint="None. Nobody can take this course until you add a group." />
    </M7Modal>
  );
}