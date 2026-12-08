import mongoose from 'mongoose';
import { Course, CourseOffering, GraduationPlan, MandatoryRemovalRequest, Term, User } from '../../models/index.js';
import { EXTRA_HOUR_PRICES } from '../../models/ExtraHoursRequest.js';
import { ApiError } from '../../utils/ApiError.js';
import { getCreditAllowance } from '../../utils/advising.js';
import { checkBachelorCourseLimits, isHumanities, BACHELOR_PROJECT_SEASONS } from '../../utils/bachelorProject.js';
import { PROBATION_GPA } from '../../utils/grades.js';
import { requireActiveAdvisor } from '../../middleware/auth.js';
import { sessionsOverlap } from '../../services/offeringRules.js';
import { findCurrentTerm } from '../../services/termDeadlines.js';
import { mandatoryCandidates } from '../../services/m09-schedule-rules.js';
import { BACHELOR_PROJECT, bachelorEligibilityOf, loadAttempts, loadRemaining } from '../../controllers/m10-academic.controller.js';
import { limitsFor } from '../../controllers/m08-extra-hours.controller.js';
import { DIFFICULTY_SCORE, ESTIMATE_LABEL, insightOf } from '../data/courseInsights.js';

/**
 * "Hey Slotify" COURSE PLANNER v2 (Person A). ADVISING students only. Advisory: every result is a SUGGESTION, the
 * Advisor builds the schedule (reqs 62-72). Read-only: it never changes data.
 *
 *   planNextTerm(studentId, { viewer, termId?, include?, exclude? })  bundles: "Fastest to graduate", "Balanced", "Lighter load"
 *   canTakeCourse(studentId, code, { viewer, termId? })               which hard rules pass / fail for one course
 * Person B's advisor tools import these: the viewer is checked inside (assertCanView).
 *
 * Reused, read-only: loadAttempts / loadRemaining / bachelorEligibilityOf / BACHELOR_PROJECT (Module 10),
 * mandatoryCandidates (Module 9), limitsFor (Module 8, graduating-within-a-year rule), getCreditAllowance,
 * checkBachelorCourseLimits, sessionsOverlap, findCurrentTerm, EXTRA_HOUR_PRICES, requireActiveAdvisor.
 * Copied because private: the approved-removal query of validateSchedule (MandatoryRemovalRequest.distinct ... 'Approved').
 *
 * HARD RULES (a course that breaks one is never in a bundle):
 *   1 remaining (not passed, not in progress)       2 prerequisites passed (in progress counts for the NEXT term only)
 *   3 offered in the target term: a published offering, otherwise Course.offeringSeasons includes the season
 *     ("usually offered in <season> (estimated)", "— not published yet" when the term has other offerings; no clash check)      4 mandatory (failed / unattended) first, unless an approved removal
 *   5 total <= the allowance of the PROJECTED semester   6 a clash-free group combination (when groups are known)
 *   7 never two courses of a RESTRICTED_PAIRS pair       + at most MAX_SEMESTERS_AHEAD semesters ahead of the plan
 * Bachelor project (req 60, same rule as bachelorCounting in m09-schedule-rules): only if eligible and the term is
 * Winter / Spring; with it at most 2 core + 2 humanities (checkBachelorCourseLimits). The project counts 2 h and core
 * courses count in the allowance as usual; humanities taken with it are extra hours (approval + payment, reqs 60 / 83):
 * listed with their estimated cost (EXTRA_HOUR_PRICES), never added.
 * SOFT FACTORS (data/courseInsights.js, STUDENT ESTIMATES): scoreAdjustments (ranking tie-breaker) and termWarnings
 * ("Be careful:" warnings). They NEVER remove a course; the "Balanced" bundle only tries alternatives first.
 */

/** Courses recommended for more than this many semesters after the projected one are left out ("planned for semester N"). */
export const MAX_SEMESTERS_AHEAD = 1;

/**
 * Req 64 mentions restricted CS / Math / Physics pairs that may not be taken in the same term. The exact list comes in
 * PR #3 (course data). Each entry: ['CODE A', 'CODE B']. Two courses of one pair are never put in the same bundle.
 */
export const RESTRICTED_PAIRS = [];

/** The "Lighter load" bundle fills up to this share of the allowance (mandatory courses always stay in). */
export const LIGHTER_SHARE = 0.75;

/**
 * Ranking tie-breaker after the six priorities (higher = earlier), from the student estimates: an easier course wins a
 * tie ((3 − difficulty points) × 0.1; 0 when the course is not rated). It never removes a course.
 */
export function scoreAdjustments(course) {
  const i = insightOf(course?.code);
  const score = i ? DIFFICULTY_SCORE[i.difficulty] : null;
  return typeof score === 'number' ? Math.round((3 - score) * 10) / 100 : 0;
}

const SEASON_NEXT = { Winter: 'Spring', Spring: 'Summer', Summer: 'Winter' };
const ENGLISH = /^(AS|SM|CPS|RPW) ?\d/; // English courses (bachelor eligibility, req 59)
const isId = (v) => mongoose.isValidObjectId(v);
const squash = (code) => String(code ?? '').replace(/\s+/g, '').toUpperCase();

/** "csen701" / "CSEN  701" -> "CSEN 701" when it matches a known code (case and spaces ignored); otherwise trimmed as given. */
export function canonicalCode(code, knownCodes) {
  const want = squash(code);
  return knownCodes.find((k) => squash(k) === want) ?? String(code ?? '').trim();
}

// ---------------------------------------------------------------- terms and semesters (pure)

/** The term after this one: Winter -> Spring (same year) -> Summer (same year) -> Winter (next year). */
export function nextTermOf({ season, academicYear }) {
  const next = SEASON_NEXT[season];
  if (next !== 'Winter') return { season: next, academicYear };
  const y = Number(String(academicYear).slice(0, 4)) + 1;
  return { season: 'Winter', academicYear: `${y}/${y + 1}` };
}

/** The semester a student is in during the target term: +1 for each Winter -> Spring step; Spring -> Summer and Summer -> Winter keep it. */
export function projectedSemester(currentSemester, from, to) {
  let semester = currentSemester;
  let t = { season: from.season, academicYear: from.academicYear };
  for (let i = 0; i < 12 && !(t.season === to.season && t.academicYear === to.academicYear); i += 1) {
    if (t.season === 'Winter') semester += 1;
    t = nextTermOf(t);
  }
  return Math.min(10, semester);
}

// ---------------------------------------------------------------- prerequisite graph (pure)

/**
 * For the remaining courses: unlocks = how many remaining courses need it (directly or down the chain);
 * chainLength = the longest prerequisite chain that starts at it (1 = nothing needs it). Map code -> { unlocks, chainLength }.
 */
export function prerequisiteInfo(courses) {
  const codes = new Set(courses.map((c) => c.code));
  const dependents = new Map([...codes].map((c) => [c, []]));
  for (const c of courses) for (const p of c.prerequisites ?? []) if (codes.has(p)) dependents.get(p).push(c.code);

  const chain = new Map();
  const chainOf = (code, seen = new Set()) => {
    if (chain.has(code)) return chain.get(code);
    if (seen.has(code)) return 1; // a cycle in the data: stop
    seen.add(code);
    const n = 1 + Math.max(0, ...dependents.get(code).map((d) => chainOf(d, seen)));
    chain.set(code, n);
    return n;
  };
  const out = new Map();
  for (const code of codes) {
    const all = new Set();
    const stack = [...dependents.get(code)];
    while (stack.length) {
      const d = stack.pop();
      if (all.has(d)) continue;
      all.add(d);
      stack.push(...dependents.get(d));
    }
    out.set(code, { unlocks: all.size, chainLength: chainOf(code) });
  }
  return out;
}

// ---------------------------------------------------------------- clash check (pure)

/**
 * One clash-free choice of groups for a set of courses, or null.
 *   items: [{ code, options: [offering] }]   options > 1 for an elective slot (any one of them); an offering without
 *   groups adds nothing. For each offering: one group of every type it has, with a free seat, whose sessions overlap no
 *   session already chosen. Returns [{ code, offeringCode, groups: [{ type, groupNumber }] }].
 */
export function findClashFree(items) {
  const chosen = [];
  const picked = [];
  const groupChoices = (offering) => {
    const byType = new Map();
    for (const g of offering.groups ?? []) {
      if ((g.assignedCount ?? 0) >= g.maxCapacity) continue; // full
      byType.set(g.type, [...(byType.get(g.type) ?? []), g]);
    }
    const types = [...new Set((offering.groups ?? []).map((g) => g.type))];
    if (types.some((t) => !byType.has(t))) return []; // a type with every group full
    const combos = [[]];
    for (const t of types) {
      const next = [];
      for (const c of combos) for (const g of byType.get(t)) next.push([...c, g]);
      combos.splice(0, combos.length, ...next);
      if (combos.length > 500) break;
    }
    return combos;
  };
  const fits = (groups) => {
    const sessions = groups.flatMap((g) => g.sessions ?? []);
    for (let i = 0; i < sessions.length; i += 1) for (let j = i + 1; j < sessions.length; j += 1) if (sessionsOverlap(sessions[i], sessions[j])) return false;
    return sessions.every((s) => !picked.some((p) => sessionsOverlap(s, p)));
  };
  const solve = (i) => {
    if (i === items.length) return true;
    for (const offering of items[i].options) {
      if (chosen.some((c) => c.offeringCode === offering.code)) continue; // two elective slots never take the same course
      const combos = (offering.groups ?? []).length ? groupChoices(offering) : [[]];
      for (const groups of combos) {
        if (!fits(groups)) continue;
        const sessions = groups.flatMap((g) => g.sessions ?? []);
        picked.push(...sessions);
        chosen.push({ code: items[i].code, offeringCode: offering.code, groups: groups.map((g) => ({ type: g.type, groupNumber: g.groupNumber })) });
        if (solve(i + 1)) return true;
        chosen.pop();
        picked.splice(picked.length - sessions.length, sessions.length);
      }
    }
    return false;
  };
  return solve(0) ? chosen : null;
}

// ---------------------------------------------------------------- "Be careful" warnings (pure, never block)

const listText = (codes) => (codes.length <= 2 ? codes.join(' and ') : `${codes.slice(0, -1).join(', ')} and ${codes.at(-1)}`);

/**
 * Soft warnings for a set of courses, from the STUDENT ESTIMATES (data/courseInsights.js). They never remove a course.
 *   courses: [{ code }]  -> { warnings: ['Be careful: ...'], info: [...] }
 * 2+ toughest · 2+ heavy content · 3+ big projects (2 = info) · average difficulty >= 4 (at least 2 rated courses) ·
 * team matters / notes = info on that course.
 */
export function termWarnings(courses) {
  const rated = courses.map((c) => ({ code: c.code, i: insightOf(c.code) })).filter((x) => x.i);
  const warnings = [];
  const info = [];
  const toughest = rated.filter((x) => x.i.toughest).map((x) => x.code);
  if (toughest.length >= 2) warnings.push(`Be careful: ${listText(toughest)} are ${toughest.length === 2 ? 'both' : 'all'} among the hardest courses.`);
  const heavy = rated.filter((x) => x.i.heavyContent);
  if (heavy.length >= 2) warnings.push(`Be careful: ${listText(heavy.map((x) => `${x.code} (${x.i.heavyContent} lectures)`))} together are a lot of material.`);
  const big = rated.filter((x) => x.i.project === 'big').map((x) => x.code);
  if (big.length >= 3) warnings.push(`Be careful: ${big.length} big projects this term (${listText(big)}).`);
  else if (big.length === 2) info.push(`Two big projects this term: ${listText(big)}. Plan your time for both.`);
  const scores = rated.map((x) => DIFFICULTY_SCORE[x.i.difficulty]).filter((n) => typeof n === 'number');
  if (scores.length >= 2 && scores.reduce((a, b) => a + b, 0) / scores.length >= 4 - 1e-9) warnings.push('Be careful: this looks like a very heavy term.');
  for (const x of rated) {
    if (x.i.notes) info.push(`${x.code}: ${x.i.notes}${x.i.teamMatters ? ' Pick your team early.' : ''}`);
    else if (x.i.teamMatters) info.push(`${x.code}: the team matters a lot; pick your team early.`);
  }
  return { warnings, info };
}

/** What a course shows of its estimate (null when not rated). */
export function estimateOf(code) {
  const i = insightOf(code);
  if (!i) return null;
  return {
    difficulty: i.difficulty,
    project: i.project ? `${i.project}${i.projectWork === 'individual' ? ' (individual)' : ' (group)'}` : null,
    heavyContent: i.heavyContent ?? null,
    toughest: Boolean(i.toughest),
    timeConsuming: Boolean(i.timeConsuming),
    notes: i.notes ?? null,
    label: ESTIMATE_LABEL,
  };
}

/** Would adding this course stack a 2nd "toughest" or a 2nd heavy-content course? */
const stacks = (code, chosen) => {
  const i = insightOf(code);
  if (!i) return false;
  const others = chosen.map((c) => insightOf(c.code)).filter(Boolean);
  return (i.toughest && others.some((o) => o.toughest)) || (i.heavyContent && others.some((o) => o.heavyContent));
};

// ---------------------------------------------------------------- the plan (pure, from a context)

/**
 * ctx (built by loadContext, or by hand in the load check):
 *   student { name, currentSemester, standing, gpa }   target { termId, season, academicYear, label, isNext }
 *   semester (projected) · allowance · remaining [{ kind: course|elective|bachelor, code, name, creditHours, semester,
 *   courseType, prerequisites, offeringSeasons }] · passed Set · inProgress Set · failedBefore Set
 *   mandatory Set (failed / unattended, no approved removal) · removed Set (approved removals)
 *   bachelor { eligible, reasons } · termKnown (the target term has offerings) · offerings Map code -> published offering
 *   electives [{ code, name, creditHours, prerequisites, offeringSeasons, courseType: 'elective' }] (not passed / taken)
 *   extraHours { allowed, maxTotal, reason } · restrictedPairs · include [codes] · exclude [codes]
 */
export function planFromContext(ctx) {
  const info = prerequisiteInfo(ctx.remaining.filter((r) => r.kind === 'course'));
  const pairs = ctx.restrictedPairs ?? RESTRICTED_PAIRS;
  const known = [...ctx.remaining.map((r) => r.code), ...(ctx.electives ?? []).map((e) => e.code), ...(ctx.passed ?? []), ...(ctx.inProgress ?? [])];
  const exclude = new Set((ctx.exclude ?? []).map((c) => canonicalCode(c, known)));
  const include = [...new Set((ctx.include ?? []).map((c) => canonicalCode(c, known)))];
  const whatIf = [];

  // ---- hard rules 1-3 (+ how far ahead) for one item -> { ok, reason, warnings, options, estimated }
  // offered: a published offering; else the usual season (estimated; "not published yet" when the term has other offerings)
  const offeredOptions = (course) => {
    const o = ctx.termKnown ? ctx.offerings.get(course.code) : null;
    if (o) return [{ ...o, code: course.code }];
    return course.offeringSeasons?.includes(ctx.target.season) ? [{ code: course.code, groups: [], estimated: true }] : [];
  };
  const notOffered = () => (ctx.termKnown ? `not offered in ${ctx.target.label}` : `not usually offered in ${ctx.target.season}`);
  const prereqCheck = (course) => {
    const warnings = [];
    for (const p of course.prerequisites ?? []) {
      if (ctx.passed.has(p)) continue;
      if (ctx.inProgress.has(p) && ctx.target.isNext) warnings.push(`if you pass ${p} this term`);
      else return { ok: false, reason: ctx.inProgress.has(p) ? `needs ${p} (in progress now, and the result comes after this term)` : `needs ${p} first` };
    }
    return { ok: true, warnings };
  };
  const evaluate = (item) => {
    if (item.kind === 'bachelor') {
      if (!ctx.bachelor.eligible) return { ok: false, reason: `not eligible for the bachelor project yet${ctx.bachelor.reasons?.length ? ` (${ctx.bachelor.reasons[0]})` : ''}` };
      if (!BACHELOR_PROJECT_SEASONS.includes(ctx.target.season)) return { ok: false, reason: `the bachelor project is only in ${BACHELOR_PROJECT_SEASONS.join(' or ')}` };
      if (item.semester > ctx.semester + MAX_SEMESTERS_AHEAD) return { ok: false, reason: `planned for semester ${item.semester}` };
      return { ok: true, warnings: [], options: [{ code: item.code, groups: [] }], estimated: false };
    }
    if (item.semester > ctx.semester + MAX_SEMESTERS_AHEAD && !ctx.mandatory.has(item.code)) return { ok: false, reason: `planned for semester ${item.semester}` };
    if (item.kind === 'elective') {
      const options = ctx.electives
        .filter((e) => !exclude.has(e.code) && prereqCheck(e).ok)
        .flatMap((e) => offeredOptions(e).map((o) => ({ ...o, name: e.name })));
      if (!options.length) return { ok: false, reason: ctx.termKnown ? `no elective is offered in ${ctx.target.label}` : `electives are not usually offered in ${ctx.target.season}` };
      return { ok: true, warnings: [], options, estimated: options.every((o) => o.estimated) };
    }
    const pre = prereqCheck(item);
    if (!pre.ok) return pre;
    const options = offeredOptions(item);
    if (!options.length) return { ok: false, reason: notOffered() };
    return { ok: true, warnings: pre.warnings, options, estimated: Boolean(options[0].estimated) };
  };
  const estimatedText = () => `usually offered in ${ctx.target.season} (estimated${ctx.termKnown ? ' — not published yet' : ''})`;

  // ---- candidates and ranking
  const notPossible = [];
  const candidates = [];
  for (const item of ctx.remaining) {
    if (exclude.has(item.code)) {
      notPossible.push({ code: item.code, name: item.name, reason: 'left out on request' });
      continue;
    }
    const ev = evaluate(item);
    if (!ev.ok) {
      notPossible.push({ code: item.code, name: item.name, reason: ev.reason });
      continue;
    }
    const pi = info.get(item.code) ?? { unlocks: 0, chainLength: 1 };
    const why = [];
    const mandatory = ctx.mandatory.has(item.code);
    const forBachelor = !ctx.bachelor.eligible && item.kind === 'course' && (item.semester <= 6 || ENGLISH.test(item.code));
    const seasons = item.kind === 'bachelor' ? BACHELOR_PROJECT_SEASONS : item.offeringSeasons ?? [];
    const onlyNow = seasons.length === 1 && seasons[0] === ctx.target.season;
    if (mandatory) why.push('mandatory: you failed or missed it before (req 61)');
    if (ctx.removed.has(item.code)) why.push('not mandatory this term: an approved removal applies');
    if (item.kind === 'bachelor') why.push('the bachelor project is needed to graduate and you are eligible');
    if (forBachelor) why.push('counts toward bachelor project eligibility (semesters 1-6 and English)');
    if (pi.unlocks) why.push(`unlocks ${pi.unlocks} later course${pi.unlocks === 1 ? '' : 's'}`);
    if (pi.chainLength > 2) why.push(`starts a chain of ${pi.chainLength} courses`);
    why.push(item.kind === 'elective' ? `elective slot (semester ${item.semester})` : `recommended for semester ${item.semester}`);
    if (onlyNow) why.push(`only offered in ${ctx.target.season}: take it now or wait a year`);
    if (ev.estimated) why.push(estimatedText());
    candidates.push({
      ...item,
      ev,
      why,
      warnings: [...(ev.warnings ?? [])],
      included: include.includes(item.code),
      key: [mandatory ? 1 : 0, include.includes(item.code) ? 1 : 0, item.kind === 'bachelor' ? 1 : 0, forBachelor ? 1 : 0, pi.unlocks, pi.chainLength, -item.semester, onlyNow ? 1 : 0, scoreAdjustments(item)],
    });
  }
  const byKey = (a, b) => {
    for (let i = 0; i < a.key.length; i += 1) if (a.key[i] !== b.key[i]) return b.key[i] - a.key[i];
    return String(a.code).localeCompare(String(b.code));
  };
  candidates.sort(byKey);

  // ---- what-if: included courses that break a hard rule
  for (const code of include) {
    if (candidates.some((c) => c.code === code)) continue;
    const np = notPossible.find((n) => n.code === code);
    if (np) whatIf.push({ code, ok: false, reason: np.reason });
    else if (ctx.passed.has(code)) whatIf.push({ code, ok: false, reason: 'already passed' });
    else if (ctx.inProgress.has(code)) whatIf.push({ code, ok: false, reason: 'you are taking it this term' });
    else whatIf.push({ code, ok: false, reason: 'not a remaining course of your major' });
  }

  // ---- bundles
  const allowance = ctx.allowance;
  const priceOf = (c) => EXTRA_HOUR_PRICES[ctx.failedBefore.has(c.code) ? 'repeated' : 'new'];
  const pairClash = (a, chosen) => {
    const hit = pairs.find(([x, y]) => (x === a.code && chosen.some((c) => c.code === y)) || (y === a.code && chosen.some((c) => c.code === x)));
    return hit ? `cannot be taken with ${hit[0] === a.code ? hit[1] : hit[0]} in the same term (restricted pair)` : null;
  };
  const clashItems = (list) =>
    list.filter((c) => c.ev.options.some((o) => (o.groups ?? []).length)).map((c) => ({ code: c.code, options: c.ev.options.filter((o) => (o.groups ?? []).length) }));

  /**
   * withProject: the bachelor project first (2 h) + at most 2 core (checkBachelorCourseLimits); core and electives count in
   * the allowance as usual; humanities are extra hours (req 60, bachelorCounting): listed with their cost, never added.
   * avoidStacking (Balanced): a 2nd toughest / heavy-content course waits until the end, when no other course fits.
   */
  const build = (label, cap, { withProject, avoidStacking = false }) => {
    const chosen = [];
    const leftOut = [];
    const bachelorHumanities = [];
    let hours = 0; // allowance hours
    const project = withProject ? candidates.find((c) => c.kind === 'bachelor') : null;
    if (project) {
      chosen.push(project);
      hours += project.creditHours;
    }
    const tryAdd = (c) => {
      const mandatory = ctx.mandatory.has(c.code);
      if (project) {
        if (c.courseType === 'huma') {
          const cost = c.creditHours * priceOf(c);
          bachelorHumanities.push({ code: c.code, name: c.name, creditHours: c.creditHours, estimatedCost: cost, label: "extra hours with the bachelor project (needs your advisor's request and payment, req 60/83)" });
          return 'with the bachelor project, humanities are extra hours your advisor must request (req 60): see the list';
        }
        const others = chosen.filter((x) => x.kind !== 'bachelor');
        const problems = checkBachelorCourseLimits([...others, c].map((x) => ({ code: x.code, courseType: x.kind === 'elective' ? 'elective' : x.courseType })));
        if (problems.length) return problems[0];
      }
      if (hours + c.creditHours > (mandatory ? allowance : cap)) return hours + c.creditHours > allowance ? `over the allowance (${allowance} h)` : `over the lighter load (${cap} h)`;
      const pair = pairClash(c, chosen);
      if (pair) return pair;
      if (clashItems([c]).length && !findClashFree(clashItems([...chosen, c]))) {
        const blockers = chosen.filter((x) => clashItems([x]).length && !findClashFree(clashItems([x, c]))).map((x) => x.code);
        return blockers.length ? `no clash-free group with ${blockers.join(', ')}` : 'no clash-free group (or every group is full)';
      }
      chosen.push(c);
      hours += c.creditHours;
      return null;
    };
    const deferred = [];
    for (const c of candidates) {
      if (c.kind === 'bachelor') continue;
      if (avoidStacking && !ctx.mandatory.has(c.code) && stacks(c.code, chosen)) {
        deferred.push(c); // try the alternatives first
        continue;
      }
      const why = tryAdd(c);
      if (why) leftOut.push({ code: c.code, reason: why });
    }
    for (const c of deferred) {
      const why = tryAdd(c);
      if (why) leftOut.push({ code: c.code, reason: why });
    }

    const fit = findClashFree(clashItems(chosen));
    const ordered = [...chosen].sort(byKey);
    const courses = ordered.map((c) => {
      const why = [...c.why];
      if (c.kind === 'elective') {
        const names = c.ev.options.map((o) => o.code);
        const pick = fit?.find((f) => f.code === c.code)?.offeringCode;
        why.push(`choose one of: ${names.slice(0, 6).join(', ')}${pick ? ` (${pick} fits the week)` : ''}`);
      }
      return { code: c.code, name: c.name, creditHours: c.creditHours, kind: c.kind, why, warnings: [...c.warnings], estimate: c.kind === 'course' ? estimateOf(c.code) : null };
    });
    const tw = termWarnings(courses);
    return {
      label,
      courses,
      totalHours: hours,
      allowance,
      clashChecked: ctx.termKnown && courses.some((c) => clashItems(chosen.filter((x) => x.code === c.code)).length),
      warnings: tw.warnings,
      info: tw.info,
      bachelorHumanities,
      bachelorHumanitiesCost: bachelorHumanities.reduce((n, h) => n + h.estimatedCost, 0),
      estimateLabel: ESTIMATE_LABEL,
      leftOut,
    };
  };

  const projectPossible = candidates.some((c) => c.kind === 'bachelor');
  const lighterCap = Math.floor(allowance * LIGHTER_SHARE);
  const fastest = build('Fastest to graduate', allowance, { withProject: projectPossible });
  const balanced = build('Balanced', allowance, { withProject: projectPossible, avoidStacking: true });
  const lighter = build('Lighter load', lighterCap, { withProject: false });

  // included courses that passed the hard rules but did not make it into a bundle
  for (const code of include) {
    if (whatIf.some((w) => w.code === code)) continue;
    const inF = fastest.courses.some((c) => c.code === code);
    const reason = fastest.leftOut.find((l) => l.code === code)?.reason;
    whatIf.push(inF ? { code, ok: true, reason: 'added to "Fastest to graduate"' } : { code, ok: false, reason: reason ?? 'did not fit' });
  }

  const notes = [`Allowance ${allowance} h, based on semester ${ctx.semester} next term (${ctx.student.standing === 'probation' ? 'on probation: 25% fewer hours' : 'good standing'}).`];
  if (!ctx.termKnown) notes.push(`${ctx.target.label} has no course offerings yet: "offered" is estimated from the usual seasons, and clashes cannot be checked.`);
  else if (candidates.some((c) => c.ev.estimated)) notes.push('Courses marked "estimated — not published yet" are usually offered in this season but have no published offering yet, so their clashes cannot be checked.');
  if (typeof ctx.student.gpa === 'number' && (ctx.student.gpa >= PROBATION_GPA || PROBATION_GPA - ctx.student.gpa <= 0.3)) {
    notes.push('Your GPA is close to or above the probation line (3.70): the lighter load is safer, and the GPA coach can show which grades you need.');
  }
  if (projectPossible) notes.push('With the bachelor project, core courses count in your allowance; humanities are extra hours your advisor must request and you pay for (req 60).');
  notes.push(`Difficulty, projects and workload are ${ESTIMATE_LABEL}, not official.`);

  return {
    student: ctx.student,
    target: ctx.target,
    semester: ctx.semester,
    allowance,
    bundles: { fastest, balanced, lighter },
    notPossible,
    whatIf,
    extraHours: { ...ctx.extraHours, prices: { ...EXTRA_HOUR_PRICES } },
    notes,
  };
}

// ---------------------------------------------------------------- viewer + loading (database)

/** Req 50, 53, 54: a student sees only themselves (and must be an advising student); an active advisor and the Coordinator see any advising student. */
export function assertCanView(viewer, student) {
  if (!viewer) throw new ApiError(401, 'Please log in');
  if (viewer.role === 'student') {
    if (viewer.student?.studentType !== 'advising') throw new ApiError(403, 'The course planner is for advising students');
    if (String(viewer._id) !== String(student?._id)) throw new ApiError(403, 'You can only plan your own courses');
  } else if (viewer.role === 'advisor') {
    requireActiveAdvisor({ user: viewer }, null, (err) => {
      if (err) throw new ApiError(403, 'Your advisor access is not active');
    });
  } else if (viewer.role !== 'coordinator') {
    throw new ApiError(403, 'The course planner is for advising students, advisors and the Coordinator');
  }
  if (!student || student.role !== 'student' || student.student?.studentType !== 'advising') throw new ApiError(404, 'Advising student not found');
}

async function loadStudent(studentId, viewer) {
  if (viewer?.role === 'student' && viewer.student?.studentType !== 'advising') assertCanView(viewer, null); // 403 before any lookup
  if (!isId(studentId)) throw new ApiError(400, 'Invalid student id');
  const student = String(viewer?._id) === String(studentId) ? viewer : await User.findById(studentId);
  assertCanView(viewer, student);
  return student;
}

async function targetTermOf(current, termId) {
  if (termId) {
    if (!isId(termId)) throw new ApiError(400, 'Invalid term id');
    const t = await Term.findById(termId).lean();
    if (!t) throw new ApiError(404, 'Term not found');
    return t;
  }
  const next = nextTermOf(current);
  return (await Term.findOne(next).lean()) ?? { ...next, _id: null };
}

async function loadContext(student, { termId, include, exclude }) {
  const current = await findCurrentTerm().lean();
  if (!current) throw new ApiError(409, 'No current term is set yet');
  const term = await targetTermOf(current, termId);
  const next = nextTermOf(current);
  const target = {
    termId: term._id ? String(term._id) : null,
    season: term.season,
    academicYear: term.academicYear,
    label: `${term.season} ${term.academicYear}`,
    isNext: term.season === next.season && term.academicYear === next.academicYear,
  };
  const s = student.student;
  const semester = projectedSemester(s.currentSemester, current, term);
  const allowance = getCreditAllowance(semester, s.academicStanding);

  const attempts = await loadAttempts(student._id);
  const remaining = await loadRemaining(student, attempts);
  if (!remaining.declared) throw new ApiError(409, 'The major is not declared yet, so there is no curriculum to plan from');
  const passed = new Set(attempts.filter((a) => a.status === 'passed').map((a) => a.courseCode));
  const inProgress = new Set(attempts.filter((a) => a.status === 'in_progress').map((a) => a.courseCode));
  const failedBefore = new Set(attempts.filter((a) => a.status === 'failed' || a.status === 'unattended').map((a) => a.courseCode));

  const codes = remaining.items.filter((i) => i.kind === 'course').map((i) => i.courseCode);
  const [catalogue, electiveDocs, candidates, removed, offerings, anyOffering, eligibility, limits] = await Promise.all([
    Course.find({ code: { $in: codes } }).select('code courseType').lean(),
    Course.find({ courseType: 'elective' }).select('code name creditHours prerequisites offeringSeasons').lean(),
    mandatoryCandidates(student._id),
    term._id ? MandatoryRemovalRequest.distinct('courseCode', { student: student._id, term: term._id, status: 'Approved' }) : [],
    term._id ? CourseOffering.find({ term: term._id, isPublished: true }).populate('course', 'code').lean() : [],
    term._id ? CourseOffering.exists({ term: term._id }) : null,
    bachelorEligibilityOf(student),
    limitsFor(student, term._id ? term : { _id: null }),
  ]);
  const typeOf = new Map(catalogue.map((c) => [c.code, c.courseType]));
  const removedSet = new Set(removed);
  const onProbation = limits.onProbation;
  const maxTotal = onProbation ? allowance : limits.graduatingWithinYear ? 34 : Math.min(34, allowance + 3);

  return {
    student: { _id: String(student._id), name: student.fullName, studentId: s.studentId, major: s.major, currentSemester: s.currentSemester, standing: s.academicStanding, gpa: s.gpa ?? null },
    target,
    semester,
    allowance,
    remaining: remaining.items.map((i) => ({
      kind: i.kind,
      code: i.kind === 'course' ? i.courseCode : i.planKey,
      name: i.courseName,
      creditHours: i.creditHours,
      semester: i.semester,
      courseType: i.kind === 'course' ? typeOf.get(i.courseCode) : i.kind,
      prerequisites: i.prerequisites ?? [],
      offeringSeasons: i.offeringSeasons ?? [],
    })),
    passed,
    inProgress,
    failedBefore,
    mandatory: new Set(candidates.map((c) => c.courseCode).filter((c) => !removedSet.has(c))),
    removed: removedSet,
    bachelor: eligibility,
    termKnown: Boolean(anyOffering),
    offerings: new Map(offerings.filter((o) => o.course?.code).map((o) => [o.course.code, { groups: o.groups ?? [] }])),
    electives: electiveDocs.filter((e) => !passed.has(e.code) && !inProgress.has(e.code)).map((e) => ({ ...e, courseType: 'elective' })),
    extraHours: {
      allowed: !onProbation,
      maxTotal,
      available: Math.max(0, maxTotal - allowance),
      graduatingWithinYear: limits.graduatingWithinYear,
      reason: onProbation ? 'on probation: extra hours are not allowed' : limits.graduatingWithinYear ? 'graduating within one year: up to 34 hours in total' : 'not graduating within one year: at most 3 hours above the allowance, never above 34',
    },
    restrictedPairs: RESTRICTED_PAIRS,
    include: include ?? [],
    exclude: exclude ?? [],
  };
}

/** The two suggested bundles for the target term (default: the term after the current one). */
export async function planNextTerm(studentId, { viewer, termId = null, include = [], exclude = [] } = {}) {
  const student = await loadStudent(studentId, viewer);
  return planFromContext(await loadContext(student, { termId, include, exclude }));
}

// ---------------------------------------------------------------- can I take ... ? (pure + loader)

/** The prerequisite chain of a course, as nested codes with their status: [{ code, status, prerequisites: [...] }]. */
export function prerequisiteChain(code, courseByCode, ctx, depth = 0) {
  const course = courseByCode.get(code);
  if (!course || depth > 8) return [];
  return (course.prerequisites ?? []).map((p) => ({
    code: p,
    status: ctx.passed.has(p) ? 'passed' : ctx.inProgress.has(p) ? 'in progress' : 'not passed',
    prerequisites: prerequisiteChain(p, courseByCode, ctx, depth + 1),
  }));
}

/** Pure: every hard rule for one course in this context -> { code, canTake, rules: [{ rule, ok, detail }] }. */
export function canTakeFromContext(ctx, code) {
  const rules = [];
  const item = ctx.remaining.find((r) => r.code === code);
  if (!item) {
    const why = ctx.passed.has(code) ? 'already passed' : ctx.inProgress.has(code) ? 'you are taking it this term' : 'not a remaining course of your major';
    return { code, canTake: false, rules: [{ rule: 'remaining', ok: false, detail: why }] };
  }
  rules.push({ rule: 'remaining', ok: true, detail: 'not passed and not in progress' });
  const solo = planFromContext({ ...ctx, include: [code], exclude: [] });
  const np = solo.notPossible.find((n) => n.code === code);
  const ahead = item.semester > ctx.semester + MAX_SEMESTERS_AHEAD && !ctx.mandatory.has(code);
  rules.push({ rule: 'semester', ok: !ahead, detail: ahead ? `planned for semester ${item.semester}` : `recommended for semester ${item.semester}` });
  const preFail = np && /^needs /.test(np.reason);
  rules.push({ rule: 'prerequisites', ok: !preFail, detail: preFail ? np.reason : (item.prerequisites ?? []).length ? `${item.prerequisites.join(', ')} passed${item.prerequisites.some((p) => ctx.inProgress.has(p)) ? ' or in progress (if you pass them this term)' : ''}` : 'no prerequisites' });
  const offerFail = np && /offered/.test(np.reason);
  const published = ctx.termKnown && ctx.offerings.has(code);
  rules.push({
    rule: 'offered',
    ok: !offerFail,
    detail: offerFail ? np.reason : published ? `offered in ${ctx.target.label}` : `usually offered in ${ctx.target.season} (estimated${ctx.termKnown ? ' — not published yet' : ''})`,
  });
  if (np && !preFail && !offerFail && !ahead) rules.push({ rule: 'eligibility', ok: false, detail: np.reason });
  rules.push({ rule: 'allowance', ok: item.creditHours <= ctx.allowance, detail: `${item.creditHours} h of a ${ctx.allowance} h allowance (semester ${ctx.semester} next term)` });
  if (!np) {
    const w = solo.whatIf.find((x) => x.code === code);
    const ok = Boolean(w?.ok);
    rules.push({ rule: 'fits with the other courses', ok, detail: ok ? 'fits in "Fastest to graduate" (allowance, clash-free group, restricted pairs)' : w?.reason ?? 'did not fit' });
  }
  const canTake = rules.every((r) => r.ok);
  // soft factors (student estimates): never a "no", only "be careful" with the courses that are mandatory anyway
  const mandatoryCourses = ctx.remaining.filter((r) => ctx.mandatory.has(r.code) && r.code !== code);
  const tw = termWarnings([...mandatoryCourses, item]);
  const estimate = item.kind === 'course' ? estimateOf(code) : null;
  const verdict = !canTake ? 'no' : tw.warnings.length ? 'yes_be_careful' : 'yes';
  return { code, name: item.name, canTake, verdict, rules, estimate, warnings: tw.warnings, info: tw.info, withMandatory: mandatoryCourses.map((m) => m.code), target: ctx.target };
}

export async function canTakeCourse(studentId, code, { viewer, termId = null } = {}) {
  const student = await loadStudent(studentId, viewer);
  const ctx = await loadContext(student, { termId, include: [], exclude: [] });
  const courses = await Course.find().select('code prerequisites').lean();
  const wanted = canonicalCode(code, courses.map((c) => c.code));
  const result = canTakeFromContext(ctx, wanted);
  return { ...result, prerequisiteChain: prerequisiteChain(wanted, new Map(courses.map((c) => [c.code, c])), ctx) };
}

// ---------------------------------------------------------------- graduation estimate (pure + loader)

export const MAX_ESTIMATE_TERMS = 12;
export const ESTIMATE_LABEL_TEXT =
  "Estimate — your advisor's graduation plan is what counts. It assumes you pass the courses you are taking now and every suggested course.";

/**
 * Term by term, the "Fastest to graduate" bundle of planFromContext (same hard rules as planNextTerm), each suggested
 * course then counted as passed, until nothing is left, MAX_ESTIMATE_TERMS terms, or a whole year places nothing.
 *   ctx        a planner context for the FIRST term (from loadContext); its in-progress courses count as passed
 *   termInfo   (season, academicYear) -> { termKnown, offerings } ; default: no offerings (estimated from the seasons)
 * Bachelor project: exactly as planNextTerm: only once eligible (eligible now, or every semester 1-6 course and English
 * course placed in an earlier term), only in Winter / Spring, core courses count in the allowance, humanities taken with
 * it are listed as extra hours (they stay remaining and go in a later term). If it never fits, it is listed as remaining.
 * -> { label, terms: [{ label, season, academicYear, semester, allowance, courses: [{ code, name, creditHours, kind }],
 *      hours, bachelorHumanities }], graduationTerm, remaining: [{ code, name, reason }], capped }
 */
export function graduationEstimate(ctx, termInfo = () => ({ termKnown: false, offerings: new Map() }), maxTerms = MAX_ESTIMATE_TERMS) {
  let remaining = [...ctx.remaining];
  const passed = new Set([...ctx.passed, ...ctx.inProgress]);
  const terms = [];
  let t = { season: ctx.target.season, academicYear: ctx.target.academicYear };
  let semester = ctx.semester;
  let prev = null;
  let emptyRun = 0;
  let lastPlan = null;
  let steps = 0;

  for (let i = 0; i < maxTerms && remaining.length; i += 1) {
    steps = i + 1;
    if (prev) semester = projectedSemester(semester, prev, t);
    const allowance = getCreditAllowance(semester, ctx.student.standing);
    const blocksBachelor = remaining.some((r) => r.kind === 'course' && (r.semester <= 6 || ENGLISH.test(r.code)));
    const info = termInfo(t.season, t.academicYear) ?? { termKnown: false, offerings: new Map() };
    const plan = planFromContext({
      ...ctx,
      target: { termId: null, season: t.season, academicYear: t.academicYear, label: `${t.season} ${t.academicYear}`, isNext: false },
      semester,
      allowance,
      remaining,
      passed,
      inProgress: new Set(),
      mandatory: i === 0 ? ctx.mandatory : new Set(),
      bachelor: { eligible: ctx.bachelor.eligible || !blocksBachelor, reasons: ctx.bachelor.reasons },
      termKnown: info.termKnown,
      offerings: info.offerings ?? new Map(),
      include: [],
      exclude: [],
    });
    lastPlan = plan;
    const chosen = plan.bundles.fastest.courses;
    if (chosen.length) {
      const codes = new Set(chosen.map((c) => c.code));
      remaining = remaining.filter((r) => !codes.has(r.code));
      for (const c of chosen) passed.add(c.code);
      terms.push({
        label: `${t.season} ${t.academicYear}`,
        season: t.season,
        academicYear: t.academicYear,
        semester,
        allowance,
        courses: chosen.map(({ code, name, creditHours, kind }) => ({ code, name, creditHours, kind })),
        hours: plan.bundles.fastest.totalHours,
        bachelorHumanities: plan.bundles.fastest.bachelorHumanities,
      });
      emptyRun = 0;
    } else {
      emptyRun += 1;
      if (emptyRun >= 3) break; // a whole year (Winter, Spring, Summer) places nothing: stuck
    }
    prev = t;
    t = nextTermOf(t);
  }
  const reasonOf = (code) => lastPlan?.notPossible.find((n) => n.code === code)?.reason ?? lastPlan?.bundles.fastest.leftOut.find((l) => l.code === code)?.reason ?? 'did not fit in the estimate';
  return {
    label: ESTIMATE_LABEL_TEXT,
    terms,
    graduationTerm: remaining.length ? null : terms.at(-1)?.label ?? null,
    remaining: remaining.map((r) => ({ code: r.code, name: r.name, reason: reasonOf(r.code) })),
    capped: remaining.length > 0 && steps >= maxTerms,
  };
}

/** The ACCEPTED graduation plan of a student (req 114), or the estimate. Drafts and submitted plans are never read (reqs 106, 110). */
export async function graduationOutlook(studentId, { viewer }) {
  const student = await loadStudent(studentId, viewer);
  const accepted = await GraduationPlan.findOne({ student: student._id, status: 'Accepted' }).sort({ decidedAt: -1 }).lean();
  if (accepted) {
    const terms = (accepted.terms ?? []).map((t) => ({ label: `${t.season} ${t.year}`, season: t.season, academicYear: t.year, courses: (t.plannedCourses ?? []).map((code) => ({ code })) }));
    return { source: 'accepted_plan', label: 'Your graduation plan, accepted by the Coordinator.', terms, graduationTerm: terms.at(-1)?.label ?? null, remaining: [], exitExamCourse: accepted.exitExamCourse ?? null };
  }
  const ctx = await loadContext(student, { termId: null, include: [], exclude: [] });
  const known = await Term.find().select('season academicYear').lean();
  const offerings = await CourseOffering.find({ term: { $in: known.map((k) => k._id) } }).populate('course', 'code').select('term isPublished groups course').lean();
  const byTerm = new Map(known.map((k) => [`${k.season}|${k.academicYear}`, { termKnown: false, offerings: new Map() }]));
  const keyOf = new Map(known.map((k) => [String(k._id), `${k.season}|${k.academicYear}`]));
  for (const o of offerings) {
    const entry = byTerm.get(keyOf.get(String(o.term)));
    if (!entry) continue;
    entry.termKnown = true;
    if (o.isPublished && o.course?.code) entry.offerings.set(o.course.code, { groups: o.groups ?? [] });
  }
  const est = graduationEstimate(ctx, (season, year) => byTerm.get(`${season}|${year}`));
  return { source: 'estimate', ...est };
}

export { isHumanities, BACHELOR_PROJECT };
