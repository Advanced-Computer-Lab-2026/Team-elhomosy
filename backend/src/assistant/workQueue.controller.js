import { ApiError } from '../utils/ApiError.js';
import { asyncHandler } from '../utils/asyncHandler.js';
import { ROLES } from '../constants/enums.js';
import { coordinatorQueue, COORDINATOR_TYPES } from './services/workQueue/coordinator.js';

/**
 * Hey Slotify work queues (Person B): GET /api/work-queue, plain REST with no AI.
 * Returns what is waiting on the signed-in staff member, most urgent first:
 *   { role, generatedAt, counts: { high, normal, low, total }, total, items: WorkItem[] }
 *   counts = the whole queue; total = the items matching the filters; items = at most `limit` of them.
 * Query: ?type=extra_hours,removal  ?priority=high,normal  ?limit=10  (limit 1-50, default 50)
 * READ-ONLY: it only reads, it never changes anything.
 */

// One builder per role. The Advisor and Administrator queues are added here when they exist.
const QUEUES = {
  [ROLES.COORDINATOR]: { build: coordinatorQueue, types: COORDINATOR_TYPES },
};

const PRIORITIES = ['high', 'normal', 'low'];
const MAX_LIMIT = 50;

/** "a,b" -> ['a', 'b'], checking every value is allowed (400 otherwise). undefined = no filter. */
function listParam(value, allowed, name) {
  if (value === undefined || value === '') return undefined;
  const values = String(value).split(',').map((v) => v.trim()).filter(Boolean);
  const wrong = values.filter((v) => !allowed.includes(v));
  if (wrong.length) throw new ApiError(400, `Unknown ${name}: ${wrong.join(', ')}. Use: ${allowed.join(', ')}`);
  return values;
}

function limitParam(value) {
  if (value === undefined || value === '') return MAX_LIMIT;
  const n = Number(value);
  if (!Number.isInteger(n) || n < 1 || n > MAX_LIMIT) throw new ApiError(400, `limit must be a whole number from 1 to ${MAX_LIMIT}`);
  return n;
}

export const getMyWorkQueue = asyncHandler(async (req, res) => {
  const { role } = req.user;
  if (role === ROLES.STUDENT) throw new ApiError(403, 'The work queue is for staff only');
  const queue = QUEUES[role];
  if (!queue) throw new ApiError(501, 'The work queue for your role is not available yet');

  const types = listParam(req.query.type, queue.types, 'type');
  const priorities = listParam(req.query.priority, PRIORITIES, 'priority');
  const limit = limitParam(req.query.limit);

  // Build the whole queue, then filter, then cap, so `total` counts every matching item.
  const full = await queue.build({ limit: Number.MAX_SAFE_INTEGER });
  const matching = full.items.filter(
    (item) => (!types || types.includes(item.type)) && (!priorities || priorities.includes(item.priority))
  );

  res.json({ role: full.role, generatedAt: full.generatedAt, counts: full.counts, total: matching.length, items: matching.slice(0, limit) });
});
