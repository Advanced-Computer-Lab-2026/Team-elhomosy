import { shortDay } from './schedule';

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
  { key: 'preferredGroups', label: 'Group', hint: 'A specific group number', input: 'group', icon: 'users' },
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

/** "Thu 13:45–17:15" / "Any day 08:15–13:15" */
export const rangeText = (r) => `${r.day === 'Any' ? 'Any day' : shortDay(r.day)} ${r.start}–${r.end}`;

/** How one item of a kind reads on a tag. */
export function itemText(kind, item) {
  if (KIND[kind].input === 'days') return item;
  if (KIND[kind].input === 'range') return rangeText(item);
  return `Group ${item}`;
}

/** The kinds that have items, most important first (the saved order, then any filled kind it misses). */
export const rankedKinds = (prefs) => {
  const filled = PREFERENCE_KINDS.map((k) => k.key).filter((k) => prefs[k]?.length);
  return [...prefs.priorityOrder.filter((k) => filled.includes(k)), ...filled.filter((k) => !prefs.priorityOrder.includes(k))];
};
