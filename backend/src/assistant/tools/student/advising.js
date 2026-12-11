import { defineTool, ACTION_TYPES, CARD } from '../../contracts.js';
import { AcademicRecord, Course, ExtraHoursRequest, WalletTransaction, EXTRA_HOUR_PRICES, SETTLEMENT_STATUSES } from '../../../models/index.js';
import { DAYS } from '../../../constants/enums.js';
import { PREFERENCE_KEYS } from '../../../models/SchedulingPreference.js';
import { bachelorEligibilityOf } from '../../../controllers/m10-academic.controller.js';
import { limitsFor } from '../../../controllers/m08-extra-hours.controller.js';
import { findCurrentTerm } from '../../../services/termDeadlines.js';
import { graduationOutlook, canonicalCode } from '../../services/coursePlanner.js';
import { buildPreferencesProposal, flatten, itemText, preferencesContext, versionOf } from '../../services/preferencesHelper.js';
import { cleanPreferences } from '../../../controllers/m08-templates.controller.js';
import { locate, openAction, targetId } from '../system/pages.js';
import { createPending } from '../../actions/store.js';
import { ApiError } from '../../../utils/ApiError.js';

/** Advising students' tools (Person A). Read-only: "doing" something is a button the student presses. */

const none = { type: 'object', properties: {}, additionalProperties: false };
const egp = (n) => `EGP ${Number(n ?? 0).toLocaleString('en-US')}`;
const ADVISING = { roles: ['student'], studentTypes: ['advising'] };

// ---------------------------------------------------------------- advising_bachelor_eligibility (req 59)

const advisingBachelorEligibility = defineTool({
  ...ADVISING,
  name: 'advising_bachelor_eligibility',
  description: 'Is the advising student eligible for the bachelor project (req 59: semesters 1-6 courses and the English courses including RPW), and exactly what is still missing.',
  input: none,
  run: async (_input, user) => {
    const e = await bachelorEligibilityOf(user);
    const rule = 'Rule: every semester 1-6 course and every English course (including RPW 401) must be passed; one or two failed semester 1-6 courses still count as eligible, more than two do not.';
    return {
      summary: e.eligible ? `You are eligible for the bachelor project (${e.status}). ${rule}` : `You are not eligible for the bachelor project yet: ${e.reasons.join('; ')}. ${rule}`,
      data: { eligible: e.eligible, status: e.status, missing: e.reasons, rule },
      actions: [{ type: ACTION_TYPES.OPEN, label: 'Open Academic history', to: '/academic-history' }],
      cards: [{ type: CARD.CHECKLIST, title: `Bachelor project: ${e.status}`, items: e.eligible ? [{ label: 'All requirements met', done: true }] : e.reasons.map((r) => ({ label: r, done: false })) }],
    };
  },
});

// ---------------------------------------------------------------- advising_graduation_estimate (reqs 103, 106, 110, 114)

const advisingGraduationEstimate = defineTool({
  ...ADVISING,
  name: 'advising_graduation_estimate',
  description:
    "When will the advising student graduate? Their ACCEPTED graduation plan if they have one; otherwise an ESTIMATE built term by term with the course planner's rules (assumes they pass everything). The estimate is never the official plan.",
  input: none,
  run: async (_input, user) => {
    const g = await graduationOutlook(user._id, { viewer: user });
    const termsText = g.terms.map((t) => `${t.label}: ${t.courses.map((c) => (c.code === 'BACHELOR-PROJECT' ? 'bachelor project' : c.code.startsWith('ELECTIVE') ? 'elective' : c.code)).join(', ')}`).join(' · ');
    const summary =
      g.source === 'accepted_plan'
        ? `Your accepted graduation plan ends in ${g.graduationTerm}. ${termsText}.`
        : g.graduationTerm
          ? `${g.label} Estimated graduation: ${g.graduationTerm}. ${termsText}.`
          : `${g.label} The estimate could not place everything within ${g.terms.length} terms: ${g.remaining.map((r) => `${r.code} (${r.reason})`).slice(0, 5).join('; ')}.`;
    return {
      summary,
      data: g,
      actions: [{ type: ACTION_TYPES.OPEN, label: 'Open Graduation plan', to: '/my-graduation-plan' }],
      cards: [
        {
          type: CARD.COURSE_PLAN,
          title: g.source === 'accepted_plan' ? 'Accepted graduation plan' : 'Estimate (not official)',
          estimated: g.source !== 'accepted_plan',
          terms: g.terms.map((t) => ({ label: t.label, hours: t.hours ?? t.courses.reduce((n, c) => n + (c.creditHours ?? 0), 0), courses: t.courses.map((c) => ({ code: c.code, name: c.name, creditHours: c.creditHours ?? 0, kind: c.kind })), bachelorHumanities: t.bachelorHumanities ?? [] })),
          leftOut: g.remaining,
          notes: [g.label],
        },
      ],
    };
  },
});

// ---------------------------------------------------------------- advising_extra_hours_info (reqs 83, 87, 91, 92)

/** Pure: the price of one extra hour of a course (req 83): a course failed / unattended before is "repeated". */
export const extraHourPrice = (repeated) => ({ kind: repeated ? 'repeated' : 'new', perHour: EXTRA_HOUR_PRICES[repeated ? 'repeated' : 'new'] });

/** Pure: req 83 for this student, from limitsFor's result. */
export const extraHoursRule = (limits) =>
  limits.onProbation
    ? 'You are on probation, so you cannot receive extra hours (req 83).'
    : `You can have up to ${limits.available} more extra hour${limits.available === 1 ? '' : 's'} (allowance ${limits.standardAllowance} h, at most ${limits.maxAllowed} h in total: ${limits.reason.toLowerCase()}${limits.alreadyRequested ? `; ${limits.alreadyRequested} h already requested` : ''}).`;

/** A request's link on My Extra Hours: To Pay while it awaits a payment choice, else Past Requests, ringing that request. */
function requestLink(user, r) {
  const place = r.reference ? locate(user, 'extra_hours', targetId('eh.request', r.reference), { awaiting: r.settlementStatus === SETTLEMENT_STATUSES.AWAITING_CHOICE }) : null;
  return place ? { to: place.to, ...(place.highlight && { highlight: place.highlight }) } : { to: '/my-extra-hours' };
}

/**
 * "Watch it fill it in" (phase 4a): open Scheduling Preferences, then for each changed kind fill the page's DRAFT with that
 * kind's full new list and ring its row (a kind left empty has no row: no ring), the note the same way, then ring Save.
 * The page never saves from a fill: the change is saved only by confirm-by-yes (actions/student/savePreferences.js).
 */
function preferenceSteps(p) {
  const steps = [{ op: 'open', to: '/preferences' }];
  for (const c of p.changes) {
    if (c.kind === 'note') {
      steps.push({ op: 'fill', target: 'pref.note', value: String(p.body.note ?? '') });
      if (p.body.note) steps.push({ op: 'highlight', target: 'pref.note' });
    } else if (c.kind) {
      const target = targetId('pref', c.kind);
      const items = p.body[c.kind] ?? [];
      steps.push({ op: 'fill', target, value: items });
      if (items.length) steps.push({ op: 'highlight', target });
    }
  }
  steps.push({ op: 'highlight', target: 'pref.save' });
  return steps;
}

const advisingExtraHoursInfo = defineTool({
  ...ADVISING,
  name: 'advising_extra_hours_info',
  description:
    "The extra-hours rules for THIS student (req 83: none on probation; otherwise at most 3 above the allowance, or up to 34 when graduating within one year; never above 34), the price per hour for a course (repeated EGP 1,000, new EGP 800), and their own extra-hours requests. Only the advisor can request extra hours.",
  input: { type: 'object', properties: { code: { type: 'string', minLength: 3, maxLength: 20 } }, additionalProperties: false },
  run: async (input, user) => {
    const term = await findCurrentTerm().lean();
    const limits = await limitsFor(user, term ?? { _id: null });
    let price = null;
    if (input.code) {
      const courses = await Course.find().select('code').lean();
      const code = canonicalCode(input.code, courses.map((c) => c.code));
      const repeated = Boolean(await AcademicRecord.exists({ student: user._id, courseCode: code, status: { $in: ['failed', 'unattended'] } }));
      price = { code, ...extraHourPrice(repeated), known: courses.some((c) => c.code === code) };
    }
    const requests = await ExtraHoursRequest.find({ student: user._id }).sort({ createdAt: -1 }).limit(10).select('reference status settlementStatus amount').lean();
    const how = 'Only your advisor can request extra hours. After the Coordinator approves, the hours count only once you pay or defer them to the next installment (reqs 87, 91, 92).';
    const rule = extraHoursRule(limits);
    return {
      summary: `${rule}${price ? ` ${price.code} would cost ${egp(price.perHour)} per hour (${price.kind === 'repeated' ? 'a repeated course' : 'a new course'}).` : ''} ${how}`,
      data: {
        onProbation: limits.onProbation,
        standardAllowance: limits.standardAllowance,
        maxAllowed: limits.maxAllowed,
        available: limits.available,
        alreadyRequested: limits.alreadyRequested,
        graduatingWithinYear: limits.graduatingWithinYear,
        prices: { ...EXTRA_HOUR_PRICES },
        price,
        requests: requests.map((r) => ({ reference: r.reference, status: r.status, settlementStatus: r.settlementStatus ?? null, amount: r.amount })),
      },
      actions: [{ type: ACTION_TYPES.OPEN, label: 'Open Extra hours', to: '/my-extra-hours' }],
      cards: requests.length
        ? [{ type: CARD.LIST, title: 'Your extra-hours requests', items: requests.map((r) => ({ label: r.reference ?? 'Request', detail: `${egp(r.amount)}${r.settlementStatus ? ` · ${r.settlementStatus}` : ''}`, status: r.status, ...requestLink(user, r) })) }]
        : undefined,
    };
  },
});

// ---------------------------------------------------------------- advising_preferences_helper (req 57, confirm-by-yes)

const prefItem = {
  type: 'object',
  properties: {
    type: { type: 'string', enum: [...PREFERENCE_KEYS] },
    day: { type: 'string', enum: [...DAYS, 'Any'] },
    fromSlot: { type: 'integer', minimum: 1, maximum: 5 },
    toSlot: { type: 'integer', minimum: 1, maximum: 5 },
    group: { type: 'integer', minimum: 1, maximum: 50 },
  },
  required: ['type'],
  additionalProperties: false,
};
const prefList = { type: 'array', minItems: 1, maxItems: 12, items: prefItem };

const advisingPreferencesHelper = defineTool({
  ...ADVISING,
  name: 'advising_preferences_helper',
  proposal: true,
  description:
    'PROPOSES a change to the student\'s scheduling preferences (e.g. "I work Thursday afternoons" -> add avoidedTimeRanges Thursday slots 4-5). add / remove items, or replace = the saved items of the kinds it mentions become these; note replaces the note. Builds the full new set from what is saved, checks it with the Preferences page\'s own rules, and returns a before -> after proposal. NOTHING is saved: ask "Should I save this?"; it is saved only if the student\'s very next message is a clear yes (confirm_pending_action). Types: desiredDaysOff, avoidedDays, preferredDays (need day), avoidedTimeRanges, preferredTimeRanges (fromSlot / toSlot 1-5; day optional = any day), preferredGroups (group number).',
  input: {
    type: 'object',
    properties: { add: prefList, remove: prefList, replace: prefList, note: { type: 'string', maxLength: 1000 } },
    additionalProperties: false,
  },
  run: async (input, user, ctx) => {
    if (!input.add && !input.remove && !input.replace && input.note === undefined) throw new ApiError(400, 'Give add, remove, replace or note');
    const pctx = await preferencesContext(user);
    if (!pctx.term) return { summary: 'No current term is set yet, so there are no preferences to change.', data: { proposed: false } };
    const p = buildPreferencesProposal(input, pctx, cleanPreferences);
    const saved = flatten(pctx.saved).map((x) => itemText(x.type, x.type === 'preferredGroups' ? x.group : ['desiredDaysOff', 'avoidedDays', 'preferredDays'].includes(x.type) ? x.day : x, Object.fromEntries(pctx.groups.map((g) => [g.groupNumber, g.label]))));
    if (!p.ok) {
      const why = p.nothingChanges && !p.problems.length && !p.conflicts.length ? 'This would not change anything.' : [...p.problems, ...p.conflicts].join('; ');
      return {
        summary: `Nothing was proposed: ${why}${pctx.deadlineOpen ? ' Tell me what to change.' : ''}`,
        data: { proposed: false, problems: p.problems, conflicts: p.conflicts, currentlySaved: saved },
        actions: [{ type: ACTION_TYPES.OPEN, label: 'Open Scheduling preferences', to: '/preferences' }],
      };
    }
    const pending = createPending(user, 'save_preferences', { body: p.body, changes: p.changes }, versionOf(pctx.saved), ctx ?? {});
    const summary = 'Not saved yet. Say yes to save it, or tell me what to change.';
    return {
      summary: `Proposed change to your scheduling preferences: ${p.changes.map((c) => `${c.label}: ${c.before} → ${c.after}`).join('; ')}. ${summary}`,
      data: { proposed: true, actionId: pending.id, expiresAt: pending.expiresAt, changes: p.changes, currentlySaved: saved },
      cards: [{ type: CARD.CONFIRM_ACTION, actionId: pending.id, title: 'Save your scheduling preferences?', summary, changes: p.changes, expiresAt: pending.expiresAt }],
      steps: preferenceSteps(p),
    };
  },
});

// ---------------------------------------------------------------- advising_wallet (req 89)

const advisingWallet = defineTool({
  ...ADVISING,
  name: 'advising_wallet',
  description: "The advising student's wallet balance and their last 5 wallet transactions (refund credits and payment debits, with date, related request and balance after, req 89).",
  input: none,
  run: async (_input, user) => {
    const rows = await WalletTransaction.find({ student: user._id }).sort({ createdAt: -1 }).limit(5).lean();
    const list = rows.map((t) => ({
      type: t.type,
      amount: t.amount,
      date: new Date(t.createdAt).toLocaleDateString('en-GB', { timeZone: 'Africa/Cairo', day: 'numeric', month: 'short', year: 'numeric' }),
      related: t.reference?.label ?? t.description ?? null,
      balanceAfter: t.balanceAfter,
    }));
    const balance = user.student?.walletBalance ?? 0;
    return {
      summary: `Your wallet balance is ${egp(balance)}.${list.length ? ` Last: ${list[0].type === 'credit' ? '+' : '−'}${egp(list[0].amount)} on ${list[0].date}${list[0].related ? ` (${list[0].related})` : ''}.` : ' No transactions yet.'}`,
      data: { balance, transactions: list },
      actions: [openAction(user, 'wallet', 'Open Wallet', 'wallet.history', {}, { type: ACTION_TYPES.OPEN, label: 'Open Wallet', to: '/wallet' })],
      cards: [
        {
          type: CARD.LIST,
          title: `Wallet: ${egp(balance)}`,
          items: list.map((t) => ({ label: `${t.type === 'credit' ? '+' : '−'}${egp(t.amount)} · ${t.date}`, detail: `${t.related ?? ''}${t.related ? ' · ' : ''}balance after ${egp(t.balanceAfter)}`, status: t.type })),
        },
      ],
    };
  },
});

export default [advisingBachelorEligibility, advisingGraduationEstimate, advisingExtraHoursInfo, advisingPreferencesHelper, advisingWallet];
