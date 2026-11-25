import { useCallback, useEffect, useRef, useState } from 'react';
import { Alert, Button, Icon, Spinner, useToast } from '../../../components/ui';
import { errorMessage } from '../../../api/client';
import { fetchCourseGroups, setCourseGroups } from '../api';
import { useEditGuard } from '../../m05-advisors/journey/JourneyParts';
import { TYPE_LABEL, shortDay, slotOf } from '../groupText';

/**
 * MODULE 7, reqs 75-78: ONE course of an advising student's draft, open in place on the Assign groups page
 * (it replaces the old ChooseGroupsModal).
 *   header        code + name · "x of y chosen"
 *   chosen rows   one light row per chosen group with "Change" (reopens that type's choices)
 *   options       "Choose a tutorial" + option cards (seats left / Full / Clashes with ...); full and clashing
 *                 cards are disabled, the reason is the visible text. Clicking the chosen card again unselects it
 *                 (req 78: saving then removes that group and releases its seat)
 *   bottom        Cancel · Save and next course (or Save on the last unfinished course)
 * Saving sends only what changed (assign 76, change 77); the server takes and gives back the seats. A save refused
 * because a seat was just taken shows the API message here and reloads the options.
 */

const TYPES = [
  { type: 'lecture', field: 'lectureGroup' },
  { type: 'tutorial', field: 'tutorialGroup' },
  { type: 'lab', field: 'labGroup' },
];

/** "Thu slot 4 · Sat slot 5 · H1" */
export function groupWhenText(sessions = []) {
  const times = sessions.map((s) => {
    const slot = slotOf(s);
    return `${shortDay(s.day)} ${slot ? `slot ${slot}` : s.startTime}`;
  });
  const rooms = [...new Set(sessions.map((s) => s.room).filter(Boolean))];
  return [...times, ...rooms].join(' · ');
}

/** The other class from the backend's clash text: "Sunday 10:00-11:30 clashes with CSEN 703 lecture 1 (…)" -> "CSEN 703 lecture 1". */
const clashWith = (text = '') => /clashes with (.+?) \(/.exec(text)?.[1] ?? text;

/** Can this group be picked for the student? (their own current group always can) */
const blockedOf = (g) => (g.isCurrent ? null : g.full ? 'full' : g.clashes.length ? 'clash' : null);

function OptionCard({ group, selected, onPick, disabled }) {
  const blocked = blockedOf(group);
  const off = disabled || Boolean(blocked);
  const status =
    blocked === 'full' ? (
      <span className="m07-opt__status is-full">Full</span>
    ) : blocked === 'clash' ? (
      <span className="m07-opt__status is-clash" title={group.clashes.join('\n')}>{`Clashes with ${clashWith(group.clashes[0])}`}</span>
    ) : (
      <span className="m07-opt__status is-ok">{`${group.remainingCapacity} seat${group.remainingCapacity === 1 ? '' : 's'} left`}</span>
    );
  return (
    <button
      type="button"
      aria-pressed={selected}
      aria-disabled={off || undefined}
      className={`m07-opt${selected ? ' is-selected' : ''}${blocked ? ' is-blocked' : ''}`}
      onClick={() => !off && onPick(group._id)}
    >
      <span className="m07-opt__top">
        <strong>{`${TYPE_LABEL[group.type]} ${group.groupNumber}`}</strong>
        {selected && <Icon name="checkCircle" size={16} className="m07-opt__check" />}
      </span>
      {group.sessions.map((s, i) => (
        <span key={i} className="m07-opt__when">{`${shortDay(s.day)} ${s.startTime} · ${s.room}`}</span>
      ))}
      {status}
    </button>
  );
}

export default function CourseChooser({ scheduleId, entry, hasNext, onCancel, onSaved }) {
  const toast = useToast();
  const guard = useEditGuard(); // a coordinator is asked once before changing an advisor's draft
  const course = entry.course;
  const [data, setData] = useState(null);
  const [choice, setChoice] = useState({});
  const [activeType, setActiveType] = useState(null);
  const [loading, setLoading] = useState(true);
  const [loadError, setLoadError] = useState('');
  const [saveError, setSaveError] = useState('');
  const [saving, setSaving] = useState(false);
  const gridRef = useRef(null);

  const load = useCallback(
    ({ keepChoice = false } = {}) => {
      setLoading(true);
      setLoadError('');
      return fetchCourseGroups(scheduleId, course._id)
        .then((res) => {
          setData(res);
          setChoice((cur) => {
            const fromServer = { lectureGroup: res.current.lectureGroup ?? null, tutorialGroup: res.current.tutorialGroup ?? null, labGroup: res.current.labGroup ?? null };
            if (!keepChoice) return fromServer;
            // keep what was picked unless that group can no longer be taken (e.g. its last seat just went)
            const next = { ...fromServer };
            TYPES.forEach(({ field }) => {
              const g = res.groups.find((x) => String(x._id) === String(cur[field]));
              if (g && !blockedOf(g)) next[field] = g._id;
            });
            return next;
          });
        })
        .catch((err) => setLoadError(errorMessage(err)))
        .finally(() => setLoading(false));
    },
    [scheduleId, course._id]
  );

  useEffect(() => {
    setData(null);
    setActiveType(null);
    setSaveError('');
    load();
  }, [load]);

  const types = data ? TYPES.filter(({ type }) => data.groups.some((g) => g.type === type)) : [];
  const firstMissing = types.find(({ field }) => !choice[field])?.type ?? null;
  const shown = activeType ?? firstMissing; // the type whose cards are showing
  const chosenCount = types.filter(({ field }) => choice[field]).length;
  const editable = Boolean(data && data.scheduleStatus === 'draft' && data.offering.isPublished);
  const changes = data ? types.filter(({ field }) => String(choice[field] ?? '') !== String(data.current[field] ?? '')) : [];
  const allChosen = types.length > 0 && chosenCount === types.length;

  const pick = (type, field, id) => {
    // the chosen card again: unselect it (req 78), and stay on this type
    if (String(choice[field] ?? '') === String(id)) {
      setChoice((c) => ({ ...c, [field]: null }));
      setSaveError('');
      setActiveType(type);
      return;
    }
    setChoice((c) => ({ ...c, [field]: id }));
    setSaveError('');
    // move on to the next type that still has nothing chosen; stay here when this was the last one
    const nextMissing = types.find((t) => t.type !== type && !choice[t.field]);
    setActiveType(nextMissing ? nextMissing.type : type);
  };

  // arrows move between the option cards (Tab works too); Enter / Space picks (native button)
  const onGridKey = (e) => {
    if (!['ArrowRight', 'ArrowLeft', 'ArrowDown', 'ArrowUp'].includes(e.key)) return;
    const cards = [...(gridRef.current?.querySelectorAll('.m07-opt') ?? [])];
    const i = cards.indexOf(document.activeElement);
    if (i === -1) return;
    e.preventDefault();
    const step = e.key === 'ArrowRight' || e.key === 'ArrowDown' ? 1 : -1;
    cards[(i + step + cards.length) % cards.length].focus();
  };

  const save = async () => {
    setSaving(true);
    setSaveError('');
    try {
      let schedule = null;
      if (changes.length) {
        const body = Object.fromEntries(changes.map(({ field }) => [field, choice[field] ?? null])); // only what changed
        schedule = await setCourseGroups(scheduleId, course._id, body);
        toast(`${course.code} groups saved`);
      }
      onSaved(schedule);
    } catch (err) {
      setSaveError(errorMessage(err)); // e.g. "CSEN 501 Tutorial 2 is full" when someone took the last seat meanwhile
      load({ keepChoice: true });
    } finally {
      setSaving(false);
    }
  };

  const shownGroups = data && shown ? data.groups.filter((g) => g.type === shown) : [];
  const shownField = TYPES.find((t) => t.type === shown)?.field;
  const noneFits = shownGroups.length > 0 && shownGroups.every((g) => blockedOf(g));

  return (
    <section className="m07-course is-open" aria-label={`${course.code} ${course.name}`}>
      <div className="m07-course__head">
        <span className="m07-course__title">
          <strong className="ot-mono">{course.code}</strong> {course.name}
        </span>
        {data && <span className="m07-course__count">{`${chosenCount} of ${types.length} chosen`}</span>}
      </div>

      {loading && !data && <Spinner />}
      {loadError && (
        <Alert tone="danger" title="Could not load the groups">
          {loadError}{' '}
          <Button size="sm" variant="secondary" onClick={() => load()}>
            Try again
          </Button>
        </Alert>
      )}
      {data && !data.offering.isPublished && <Alert tone="warning">{`${course.code} is not published yet, so its groups can’t be assigned.`}</Alert>}
      {data && types.length === 0 && <Alert tone="warning">{`${course.code} has no groups yet. Ask the admin to add them in Course offerings.`}</Alert>}

      {data &&
        types
          .filter(({ type, field }) => choice[field] && type !== shown)
          .map(({ type, field }) => {
            const g = data.groups.find((x) => String(x._id) === String(choice[field]));
            return (
              <div key={type} className="m07-chosen">
                <Icon name="check" size={15} className="m07-chosen__icon" />
                <span className="m07-chosen__text">{g ? `${TYPE_LABEL[type]} ${g.groupNumber} · ${groupWhenText(g.sessions)}` : `${TYPE_LABEL[type]} chosen`}</span>
                {editable && (
                  <button type="button" className="m07-linkbtn" onClick={() => setActiveType(type)}>
                    {`Change ${type}`}
                  </button>
                )}
              </div>
            );
          })}

      {data && shown && editable && (
        <div className="m07-choose">
          <span className="m07-choose__title">{`Choose a ${shown}`}</span>
          {noneFits && (
            <Alert tone="warning">{`No ${shown} fits: every ${shown} group is full or clashes with the student's other classes. Ask the admin to add a ${shown} group in Course offerings.`}</Alert>
          )}
          {saveError && (
            <Alert tone="danger" title="Not saved">
              {`${saveError} The options below were refreshed.`}
            </Alert>
          )}
          <div ref={gridRef} role="group" aria-label={`${TYPE_LABEL[shown]} group`} className="m07-opts" onKeyDown={onGridKey} aria-busy={loading || undefined}>
            {shownGroups.map((g) => (
              <OptionCard key={g._id} group={g} selected={String(choice[shownField] ?? '') === String(g._id)} disabled={!editable || saving} onPick={(id) => pick(shown, shownField, id)} />
            ))}
          </div>

        </div>
      )}
      {saveError && !(data && shown && editable) && <Alert tone="danger" title="Not saved">{saveError}</Alert>}

      <div className="m07-course__foot">
        <Button variant="secondary" onClick={onCancel} disabled={saving}>
          Cancel
        </Button>
        <Button
          variant="primary"
          loading={saving}
          disabled={!editable || (changes.length === 0 && !allChosen)}
          title={!editable ? undefined : changes.length === 0 && !allChosen ? 'Choose a group first' : undefined}
          onClick={() => (changes.length ? guard(save) : save())}
        >
          {hasNext ? 'Save and next course' : 'Save'}
        </Button>
      </div>

    </section>
  );
}
