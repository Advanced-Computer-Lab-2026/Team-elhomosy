import { GUC_SLOTS } from '../../constants/enums';

/**
 * Scheduling preferences (reqs 57, 58): the six kinds a student can state, how each item reads, and the
 * empty draft. Kind keys match the backend's PREFERENCE_KEYS.
 */
export const PREFERENCE_KINDS = [
  { key: 'desiredDaysOff', label: 'Day off', hint: 'A full free day', input: 'days', icon: 'moon' },
  { key: 'avoidedDays', label: 'Avoid day', hint: 'Fewer classes that day', input: 'days', icon: 'x' },
  { key: 'preferredDays', label: 'Preferred day', hint: 'Classes that day', input: 'days', icon: 'calendar' },
  { key: 'avoidedTimeRanges', label: 'Avoid time', hint: 'Hours to keep free', input: 'range', icon: 'clock' },
  { key: 'preferredTimeRanges', label: 'Preferred time', hint: 'Hours you would like classes', input: 'range', icon: 'clock' },
  { key: 'preferredGroups', label: 'Group', hint: 'A study group of your semester, e.g. 7DMET1', input: 'group', icon: 'users' },
];
export const KIND = Object.fromEntries(PREFERENCE_KINDS.map((k) => [k.key, k]));

// The title of a kind's row in the ranked list
export const KIND_TITLE = {
  desiredDaysOff: 'Days off',
  avoidedDays: 'Avoided days',
  preferredDays: 'Preferred days',
  avoidedTimeRanges: 'Avoided times',
  preferredTimeRanges: 'Preferred times',
  preferredGroups: 'Preferred groups',
};

export const emptyPreferences = () => ({
  desiredDaysOff: [],
  avoidedDays: [],
  preferredDays: [],
  avoidedTimeRanges: [],
  preferredTimeRanges: [],
  preferredGroups: [],
  note: '',
  priorityOrder: [],
});

/**
 * A time range in slots when it starts and ends on GUC slot boundaries: "Any day · Slots 1–3", "Tuesday · Slot 5".
 * Otherwise (older ranges that don't line up with the slots) the times: "Any day · 09:45–11:45".
 * Used by the student's page and the advisor's pop-up (itemText), so both read the same.
 */
export const rangeText = (r) => {
  const day = r.day === 'Any' ? 'Any day' : r.day;
  const from = GUC_SLOTS.find((s) => s.start === r.start);
  const to = GUC_SLOTS.find((s) => s.end === r.end);
  const when = from && to && from.slot <= to.slot ? (from.slot === to.slot ? `Slot ${from.slot}` : `Slots ${from.slot}–${to.slot}`) : `${r.start}–${r.end}`;
  return `${day} · ${when}`;
};

/**
 * How one item of a kind reads on a tag. groupLabels (optional): { [groupNumber]: "7DMET1" }, the study-group labels
 * used everywhere else; a number with no label (no such group this term) reads "Group 3".
 */
export function itemText(kind, item, groupLabels) {
  if (KIND[kind].input === 'days') return item;
  if (KIND[kind].input === 'range') return rangeText(item);
  return groupLabels?.[item] ?? `Group ${item}`;
}

/** The kinds that have items, most important first (the saved order, then any filled kind it misses). */
export const rankedKinds = (prefs) => {
  const filled = PREFERENCE_KINDS.map((k) => k.key).filter((k) => prefs[k]?.length);
  return [...prefs.priorityOrder.filter((k) => filled.includes(k)), ...filled.filter((k) => !prefs.priorityOrder.includes(k))];
};
