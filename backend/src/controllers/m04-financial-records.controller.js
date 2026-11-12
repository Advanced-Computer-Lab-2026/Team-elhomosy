import mongoose from 'mongoose';
import { ExtraHoursRequest, FinancialRecord, User, FINANCIAL_STATUSES } from '../models/index.js';
import { ROLES } from '../constants/enums.js';
import { ApiError } from '../utils/ApiError.js';
import { asyncHandler } from '../utils/asyncHandler.js';
import { escapeRegex, paging, studentSearch } from '../utils/query.js';

/**
 * MODULE 4: Financial Records (Coordinator / Administrator).
 * Lists extra-hours requests and their financial details for requirements 98-99.
 */
export const listFinancialRecords = asyncHandler(async (req, res) => {
  const { page, limit, skip } = paging(req.query);
  const search = typeof req.query.search === 'string' ? req.query.search.trim() : '';
  const filter = {};

  if (search) {
    const reference = new RegExp(escapeRegex(search), 'i');
    const studentFilter = studentSearch(search);
    const [students, requests] = await Promise.all([
      User.find({ role: ROLES.STUDENT, ...studentFilter }).select('_id').lean(),
      ExtraHoursRequest.find({
        $or: [
          { reference },
          ...(mongoose.isValidObjectId(search) ? [{ _id: new mongoose.Types.ObjectId(search) }] : []),
        ],
      })
        .select('_id')
        .lean(),
    ]);

    filter.$or = [
      { reference },
      { gatewayTransactionId: reference },
      { student: { $in: students.map((student) => student._id) } },
      { request: { $in: requests.map((request) => request._id) } },
    ];
  }

  const status = typeof req.query.status === 'string' ? req.query.status : '';
  if (status) {
    if (!Object.values(FINANCIAL_STATUSES).includes(status)) {
      throw new ApiError(400, 'Invalid financial record status');
    }
    filter.status = status;
  }

  const [items, total] = await Promise.all([
    FinancialRecord.find(filter)
      .select('request student amount settlementOption method status reference gatewayTransactionId installment paidAt confirmedAt reversal history createdAt')
      .populate('student', 'fullName student.studentId')
      .populate('request', 'reference requestDetails')
      .sort({ createdAt: -1 })
      .skip(skip)
      .limit(limit)
      .lean(),
    FinancialRecord.countDocuments(filter),
  ]);

  res.json({ items, total, page, limit });
});
