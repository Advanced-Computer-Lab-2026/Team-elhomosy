import { EmptyState, Modal } from '../../../components/ui';
import PreferencesView from '../../m08-templates/components/PreferencesView';
import { rankedKinds } from '../../m08-templates/preferences';
import './preferences-modal.css';

const day = (d) => new Date(d).toLocaleDateString('en-GB', { day: 'numeric', month: 'short', year: 'numeric' });

/**
 * MODULE 5 (req 58): an advising student's scheduling preferences, read-only, in ONE pop-up used everywhere
 * (the student's page "View" and the schedule journey's "Student preferences").
 *   "<Name>'s preferences" · "Submitted 9 Nov 2026 · most important first", then the ranked rows
 *   (rank · type · chips) and "Note from the student". A long list scrolls inside the pop-up, never the page.
 * name: the student's full name · preferences: as the API returns them (null / undefined when none)
 */
export default function PreferencesModal({ open, onClose, name, preferences }) {
  const has = Boolean(preferences) && (rankedKinds(preferences).length > 0 || Boolean(preferences.note?.trim()));
  return (
    <Modal
      open={open}
      onClose={onClose}
      icon="sliders"
      title={`${name ?? 'The student'}'s preferences`}
      description={has && preferences.updatedAt ? `Submitted ${day(preferences.updatedAt)} · most important first` : undefined}
      width={560}
    >
      <div className="m05-prefs-body">
        {has ? (
          <PreferencesView preferences={preferences} />
        ) : (
          <EmptyState icon="sliders" title="No preferences submitted" description="They still get a schedule as usual." />
        )}
      </div>
    </Modal>
  );
}
