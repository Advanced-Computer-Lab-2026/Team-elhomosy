import { defineTool, ACTION_TYPES, isHighlightId } from '../../contracts.js';
import { pagesFor } from './pages.js';

/**
 * open_page: takes the user to one of THEIR pages (tools/system/pages.js). It never changes anything.
 * Its open action is the ONLY one marked auto: true (the registry strips `auto` from every other tool), so the panel's
 * auto-run plays exactly this, and only when the user's own message asked to see something.
 * The `page` enum is built per user (inputFor), so the model is never offered a page this user can't open.
 */

const inputFor = (user) => {
  const pages = pagesFor(user);
  const keys = Object.keys(pages);
  return {
    type: 'object',
    properties: {
      page: {
        type: 'string',
        enum: keys.length ? keys : ['home'],
        description: `The page to open: ${Object.entries(pages).map(([k, p]) => `${k} = ${p.label}`).join('; ')}`,
      },
      highlight: { type: 'string', maxLength: 80, description: 'Optional: a target id on that page, only if you know one. Usually leave it out.' },
    },
    required: ['page'],
    additionalProperties: false,
  };
};

const openPage = defineTool({
  name: 'open_page',
  description:
    'Opens one of the user\'s pages in the app (by its name in the sidebar), e.g. Scheduling Preferences, Weekly Schedule, Swap Groups, Wallet, Slot Changes, Templates, Academic Terms. Call it when the user asks to see, open or go to a page. It changes nothing.',
  roles: ['student', 'advisor', 'coordinator', 'admin'],
  input: inputFor(null),
  inputFor,
  run: async (input, user) => {
    const pages = pagesFor(user);
    const target = Object.hasOwn(pages, input.page) ? pages[input.page] : null;
    if (!target) return { summary: 'That page is not available for this account.', data: { opened: false } };
    const highlight = typeof input.highlight === 'string' && isHighlightId(input.highlight) && target.targets.includes(input.highlight) ? input.highlight : undefined;
    return {
      summary: `Opening ${target.label}.`,
      data: { opened: true, page: input.page, label: target.label },
      actions: [{ type: ACTION_TYPES.OPEN, label: `Open ${target.label}`, to: target.to, ...(highlight && { highlight }), auto: true }],
    };
  },
});

export default [openPage];
