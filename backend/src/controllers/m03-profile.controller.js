import { asyncHandler } from '../utils/asyncHandler.js';

/**
 * MODULE 3: Profile, Accounts & Wallet.
 * Every handler reads the logged-in user from req.user (set by `protect`), never an id from the URL,
 * so users can only ever see their own data.
 * Only the Module 3 owner edits this file.
 */

// ---------------------------------------------------------------- GET /api/profile/advisor  (req 15)

/** The advising student's assigned advisor: name and GUC email only, or null if none is assigned yet. */
export const getMyAdvisor = asyncHandler(async (req, res) => {
  await req.user.populate({ path: 'student.assignedAdvisor', select: 'fullName email' });
  const advisor = req.user.student?.assignedAdvisor;

  res.json({
    advisor: advisor ? { _id: advisor._id, fullName: advisor.fullName, email: advisor.email } : null,
  });
});
