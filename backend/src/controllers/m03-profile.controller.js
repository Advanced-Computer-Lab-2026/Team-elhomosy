import { WalletTransaction } from '../models/index.js';
import { asyncHandler } from '../utils/asyncHandler.js';
import { paging } from '../utils/query.js';
import { ROLES, STUDENT_TYPES } from '../constants/enums.js';

/**
 * MODULE 3: Profile, Accounts & Wallet.
 * Every handler reads the logged-in user from req.user (set by `protect`), never an id from the URL,
 * so users can only ever see their own data.
 * Only the Module 3 owner edits this file.
 */

/** Only the advisor fields students may see (never the whole user document). */
const advisorView = (a) => (a ? { _id: a._id, fullName: a.fullName, email: a.email } : null);

// ---------------------------------------------------------------- GET /api/profile  (req 4)

/**
 * My profile. Everyone gets full name, GUC email and role. Students also get their student
 * details and schedule status; advising students also get their assigned advisor.
 */
export const getMyProfile = asyncHandler(async (req, res) => {
  const user = req.user;
  const profile = { _id: user._id, fullName: user.fullName, email: user.email, role: user.role };

  if (user.role === ROLES.STUDENT) {
    const s = user.student;
    profile.student = {
      studentId: s.studentId,
      studentType: s.studentType,
      major: s.major,
      currentSemester: s.currentSemester,
      academicStanding: s.academicStanding,
      scheduleStatus: s.workflow?.status ?? null,
    };

    // "Assigned Advisor (when applicable)": only advising students have one
    if (s.studentType === STUDENT_TYPES.ADVISING) {
      await user.populate({ path: 'student.assignedAdvisor', select: 'fullName email' });
      profile.student.assignedAdvisor = advisorView(user.student.assignedAdvisor);
    }
  }

  res.json({ profile });
});

// ---------------------------------------------------------------- GET /api/profile/advisor  (req 15)

/** The advising student's assigned advisor: name and GUC email only, or null if none is assigned yet. */
export const getMyAdvisor = asyncHandler(async (req, res) => {
  await req.user.populate({ path: 'student.assignedAdvisor', select: 'fullName email' });
  res.json({ advisor: advisorView(req.user.student?.assignedAdvisor) });
});

// ---------------------------------------------------------------- GET /api/profile/wallet  (req 89)

/**
 * The advising student's wallet: current balance + transaction history, newest first.
 * Each row: credit (refund) or debit (payment), amount, date, related request/payment and resulting balance.
 */
export const getMyWallet = asyncHandler(async (req, res) => {
  const { page, limit, skip } = paging(req.query);
  const filter = { student: req.user._id };

  const [items, total] = await Promise.all([
    WalletTransaction.find(filter).sort({ createdAt: -1 }).skip(skip).limit(limit).lean(),
    WalletTransaction.countDocuments(filter),
  ]);

  res.json({ balance: req.user.student?.walletBalance ?? 0, items, total, page, limit });
});
