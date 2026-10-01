import { Term } from '../models/index.js';
import { asyncHandler } from '../utils/asyncHandler.js';
import { ApiError } from '../utils/ApiError.js';

const TERM_FIELDS = [
  'academicYear',
  'season',
  'termStart',
  'termEnd',
  'teachingStart',
  'teachingEnd',
  'advisingDeadline',
  'swapDeadline',
  'isCurrent',
];

/** Pick only the allowed fields that were actually sent. */
function pickTermFields(body) {
  const data = {};
  for (const field of TERM_FIELDS) {
    if (body[field] !== undefined) data[field] = body[field];
  }
  return data;
}

/** Only one term may be "current": when one is saved as current, unset all the others. */
async function keepSingleCurrentTerm(term) {
  if (term.isCurrent) {
    await Term.updateMany({ _id: { $ne: term._id }, isCurrent: true }, { isCurrent: false });
  }
}

// ---------------------------------------------------------------- Terms (reqs 16, 17)

// GET /api/catalogue/terms
export const listTerms = asyncHandler(async (_req, res) => {
  const items = await Term.find().sort({ termStart: -1 });
  res.json({ items, total: items.length, page: 1, limit: items.length });
});

// POST /api/catalogue/terms  (req 16)
export const createTerm = asyncHandler(async (req, res) => {
  const term = await Term.create(pickTermFields(req.body));
  await keepSingleCurrentTerm(term);
  res.status(201).json({ term });
});

// PUT /api/catalogue/terms/:id  (req 17)
export const updateTerm = asyncHandler(async (req, res) => {
  const term = await Term.findById(req.params.id);
  if (!term) throw new ApiError(404, 'Term not found');

  // set() + save() (not findByIdAndUpdate) so the date rules in Term.js run
  term.set(pickTermFields(req.body));
  await term.save();
  await keepSingleCurrentTerm(term);

  res.json({ term });
});