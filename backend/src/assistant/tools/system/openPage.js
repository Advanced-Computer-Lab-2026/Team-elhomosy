import { defineTool, ACTION_TYPES } from '../../contracts.js';
import { ExtraHoursRequest, SETTLEMENT_STATUSES } from '../../../models/index.js';
import { locate, pagesFor, targetId } from './pages.js';

/**
 * open_page: takes the user to one of THEIR pages (tools/system/pages.js) and, optionally, rings one thing on it. It never
 * changes anything. Its open action is the ONLY one marked auto: true (the registry strips `auto` from every other tool),
 * so the panel's auto-run plays exactly this, and only when the user's own message asked to see something.
 * The `page` enum is built per user (inputFor). `highlight` is normalised (targetId) and kept only when the page marks it;
 * pages.js picks the ?tab= that shows it (an extra-hours request: To Pay or Past Requests, read from the student's own
 * request; a swap group: Find a Group).
 */

const inputFor = (user) => {
  const pages = pagesFor(user);
  const keys = Object.keys(pages);
  const withTargets = Object.entries(pages).filter(([, p]) => p.targets.length);
  return {
    type: 'object',
    properties: {
      page: {
        type: 'string',
        enum: keys.length ? keys : ['home'],
        description: `The page to open: ${Object.entries(pages).map(([k, p]) => `${k} = ${p.label}`).join('; ')}`,
      },
      highlight: {
        type: 'string',
        maxLength: 80,
        description: withTargets.length
          ? `Optional: the one thing to show on that page, e.g. week.slot.sunday.2 (a class: day + slot 1-5), week.course.csen701, pref.avoidedtimeranges, pref.save, swap.group.7cs2, swap.myrequest, eh.request.eh-0056, wallet.history, history.gpa, gradplan.term.winter-2027-2028, home.deadlines. Use the codes, groups and references from tool results.`
          : 'Leave it out.',
      },
    },
    required: ['page'],
    additionalProperties: false,
  };
};

/** The facts pages.js needs to pick a tab for this id (only an extra-hours request needs one: is it awaiting a payment choice?). */
async function factsFor(user, id) {
  if (!id.startsWith('eh.request.')) return {};
  const reference = id.slice('eh.request.'.length).toUpperCase();
  const r = await ExtraHoursRequest.findOne({ student: user._id, reference }).select('settlementStatus').lean();
  return r ? { awaiting: r.settlementStatus === SETTLEMENT_STATUSES.AWAITING_CHOICE } : {};
}

const openPage = defineTool({
  name: 'open_page',
  description:
    "Opens one of the user's pages in the app (by its name in the sidebar), e.g. Scheduling Preferences, Weekly Schedule, Swap Groups, Wallet, Slot Changes, Templates, Academic Terms, and can show one thing on it (highlight). Call it when the user asks to see, open or go to a page, or about one specific thing on a page. It changes nothing.",
  roles: ['student', 'advisor', 'coordinator', 'admin'],
  input: inputFor(null),
  inputFor,
  run: async (input, user) => {
    const id = typeof input.highlight === 'string' ? targetId(input.highlight) : '';
    const place = locate(user, input.page, id, id ? await factsFor(user, id) : {});
    if (!place) return { summary: 'That page is not available for this account.', data: { opened: false } };
    return {
      summary: `Opening ${place.label}.`,
      data: { opened: true, page: input.page, label: place.label, ...(place.highlight && { showing: place.highlight }) },
      actions: [{ type: ACTION_TYPES.OPEN, label: `Open ${place.label}`, to: place.to, ...(place.highlight && { highlight: place.highlight }), auto: true }],
    };
  },
});

export default [openPage];
