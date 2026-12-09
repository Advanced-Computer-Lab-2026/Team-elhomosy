/**
 * Module 11: the term-planning rules of the "meeting started" page, in ONE place, so the brief, the plan endpoint
 * and the page (which gets LOAD_RULE in the answer and recomputes it live) all say the same thing.
 *
 * Load: effort = credit hours + 3 for every course of the term that builds on a weak grade
 * (a prerequisite passed with C- or lower, or only after failing it; see weakFoundations in advisingBrief.js).
 *   Light < 18 · Balanced < 28 · Heavy >= 28
 */
export const LOAD_RULE = Object.freeze({ weakExtra: 3, balancedFrom: 18, heavyFrom: 28 });

export const LOAD_LEVELS = Object.freeze({ LIGHT: 'light', BALANCED: 'balanced', HEAVY: 'heavy' });

/** { effort, level } for `hours` credit hours with `weakCount` courses on a weak base. */
export function loadLevel(hours, weakCount = 0) {
  const effort = hours + LOAD_RULE.weakExtra * weakCount;
  const level = effort >= LOAD_RULE.heavyFrom ? LOAD_LEVELS.HEAVY : effort >= LOAD_RULE.balancedFrom ? LOAD_LEVELS.BALANCED : LOAD_LEVELS.LIGHT;
  return { effort, level };
}

/** Req 64's reasons, in the order the removal pop-up shows them (the values Module 10's endpoint accepts). */
export const REMOVAL_REASONS = Object.freeze([
  { key: 'wrong_designation_makeup', label: 'Wrong designation (makeup eligibility)' },
  { key: 'deferral_over_157_hours', label: 'Deferral: over 157 completed hours' },
  { key: 'deferral_restricted_pair', label: 'Deferral: restricted course pair' },
  { key: 'other', label: 'Other reason' },
]);
