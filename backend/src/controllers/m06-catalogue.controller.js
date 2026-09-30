import { Term } from '../models/index.js';
import { asyncHandler } from '../utils/asyncHandler.js';

export const createTerm = asyncHandler(async (req, res) => {
  const {
    academicYear,
    season,
    termStart,
    termEnd,
    teachingStart,
    teachingEnd,
    advisingDeadline,
    swapDeadline,
    isCurrent,
  } = req.body;

  const term = await Term.create({
    academicYear,
    season,
    termStart,
    termEnd,
    teachingStart,
    teachingEnd,
    advisingDeadline,
    swapDeadline,
    isCurrent,
  });

  res.status(201).json(term);
});
export const updateTerm = asyncHandler(async (req, res) => {
  const { id } = req.params;

  const {
    academicYear,
    season,
    termStart,
    termEnd,
    teachingStart,
    teachingEnd,
    advisingDeadline,
    swapDeadline,
    isCurrent,
  } = req.body;

  const term = await Term.findById(id);

  if (!term) {
    return res.status(404).json({
      message: 'Term not found',
    });
  }

  Object.assign(term, {
    academicYear,
    season,
    termStart,
    termEnd,
    teachingStart,
    teachingEnd,
    advisingDeadline,
    swapDeadline,
    isCurrent,
  });

  await term.save();

  res.status(200).json(term);
});