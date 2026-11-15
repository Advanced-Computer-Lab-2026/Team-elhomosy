import { EmptyState, Tag } from '../../../components/ui';
import { KIND_TITLE, itemText, rankedKinds } from '../preferences';

/**
 * An advising student's scheduling preferences, read-only (req 58): one numbered row per kind, most important first,
 * then the note. Shows "No preferences submitted" when there are none. Made to drop into any staff page, e.g. the
 * draft schedule builder (Sprint 2).
 * preferences: as returned by the API (null when none)
 */
export default function PreferencesView({ preferences }) {
  const ranked = preferences ? rankedKinds(preferences) : [];

  if (ranked.length === 0 && !preferences?.note) {
    return <EmptyState icon="sliders" title="No preferences submitted" description="The student has not stated any this term. They still get a schedule as usual." />;
  }

  return (
    <div className="ot-col">
      {ranked.length > 0 && (
        <ol className="ot-col ot-gap-2 ot-list-reset" aria-label="Preferences, most important first">
          {ranked.map((key, i) => (
            <li key={key} className="ot-listitem ot-listitem--bordered">
              <span className={`ot-listitem__rank${i === 0 ? ' ot-listitem__rank--first' : ''}`}>{i + 1}</span>
              <span className="ot-listitem__body">
                <span className="ot-listitem__title">{KIND_TITLE[key]}</span>
                <span className="ot-row ot-gap-1">
                  {preferences[key].map((item) => (
                    <Tag key={itemText(key, item)}>{itemText(key, item)}</Tag>
                  ))}
                </span>
              </span>
            </li>
          ))}
        </ol>
      )}
      {preferences.note && (
        <div className="ot-stack">
          <span className="ot-muted ot-text-xs ot-semibold">Note from the student</span>
          <span className="ot-prewrap">{preferences.note}</span>
        </div>
      )}
    </div>
  );
}
