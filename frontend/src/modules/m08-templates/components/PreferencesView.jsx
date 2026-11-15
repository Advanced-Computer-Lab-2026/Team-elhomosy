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
    return <EmptyState icon="sliders" title="No preferences submitted" description="The student has not stated any scheduling preferences this term. They still receive a schedule as usual." />;
  }

  return (
    <div className="ot-col">
      {ranked.length > 0 && (
        <ol className="ot-col" style={{ gap: 'var(--space-2)', listStyle: 'none', margin: 0, padding: 0 }} aria-label="Preferences, most important first">
          {ranked.map((key, i) => (
            <li key={key} className="ot-listitem ot-listitem--bordered">
              <span className={`ot-listitem__rank${i === 0 ? ' ot-listitem__rank--first' : ''}`}>{i + 1}</span>
              <span className="ot-listitem__body">
                <span className="ot-listitem__title">{KIND_TITLE[key]}</span>
                <span className="ot-row" style={{ gap: 6 }}>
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
        <div className="ot-col" style={{ gap: 4 }}>
          <span className="ot-muted" style={{ fontSize: 12, fontWeight: 600 }}>Note from the student</span>
          <span style={{ fontSize: 14, whiteSpace: 'pre-wrap' }}>{preferences.note}</span>
        </div>
      )}
    </div>
  );
}
