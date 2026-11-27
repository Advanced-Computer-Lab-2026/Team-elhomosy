import { Tag } from '../../../components/ui';
import { KIND_TITLE, itemText, rankedKinds } from '../../m08-templates/preferences';
import { Popup, PopupEmpty, PopupList } from '../journey/Popup';
import { formatDateTime } from '../utils';
import './preferences-modal.css';

/**
 * MODULE 5 (req 58): an advising student's scheduling preferences, read-only, in the journey's ONE pop-up design
 * (journey/Popup), used from the student's page ("View") and the journey header ("Preferences"):
 *   "<Name>'s preferences" · "Last updated 9 Nov 2026, 17:10 · most important first", then a list box of the ranked rows
 *   (rank · type · chips) and "Note from the student". Empty: "No preferences submitted."
 * name: the student's full name · preferences: as the API returns them (null / undefined when none)
 */
export default function PreferencesModal({ open, onClose, name, preferences }) {
  const ranked = preferences ? rankedKinds(preferences) : [];
  const note = preferences?.note?.trim();
  const has = ranked.length > 0 || Boolean(note);
  return (
    <Popup
      open={open}
      onClose={onClose}
      title={`${name ?? 'The student'}'s Preferences`}
      // the latest version's last update (date and time, the viewer's time zone); submittedAt if there is no updatedAt
      subtitle={has && (preferences.updatedAt || preferences.submittedAt) ? `Last updated ${formatDateTime(preferences.updatedAt || preferences.submittedAt)} · most important first` : name}
    >
      {has ? (
        <PopupList label="Preferences, most important first">
          {ranked.map((key, i) => (
            <li key={key} className="m05-pop__row m05-pref">
              <span className={`m05-pref__rank${i === 0 ? ' is-first' : ''}`}>{i + 1}</span>
              <span className="m05-pref__main">
                <strong>{KIND_TITLE[key]}</strong>
                <span className="m05-pref__chips">
                  {preferences[key].map((item) => (
                    <Tag key={itemText(key, item)}>{itemText(key, item)}</Tag>
                  ))}
                </span>
              </span>
            </li>
          ))}
          {note && (
            <li className="m05-pop__row m05-pref">
              <span className="m05-pref__main">
                <strong>Note from the student</strong>
                <span className="m05-pref__note">{note}</span>
              </span>
            </li>
          )}
        </PopupList>
      ) : (
        <PopupEmpty icon="sliders" title="No preferences submitted." text="They still get a schedule as usual." />
      )}
    </Popup>
  );
}
