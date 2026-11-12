import mongoose from 'mongoose';
import {
  ExtraHoursRequest,
  FinancialRecord,
  User,
  FINANCIAL_STATUSES,
  SETTLEMENT_OPTIONS,
} from '../models/index.js';
import { ROLES } from '../constants/enums.js';
import { ApiError } from '../utils/ApiError.js';
import { asyncHandler } from '../utils/asyncHandler.js';
import { escapeRegex, paging, studentSearch, toArray } from '../utils/query.js';

/**
 * MODULE 4: Financial Records (Coordinator / Administrator).
 * Lists and filters extra-hours financial records for requirements 98-100.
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

  const statuses = toArray(req.query.status) ?? [];
  if (statuses.some((status) => !Object.values(FINANCIAL_STATUSES).includes(status))) {
    throw new ApiError(400, 'Invalid financial record status');
  }
  if (statuses.length) filter.status = { $in: statuses };

  const settlementOptions = toArray(req.query.settlementOption) ?? [];
  if (settlementOptions.some((option) => !Object.values(SETTLEMENT_OPTIONS).includes(option))) {
    throw new ApiError(400, 'Invalid settlement option');
  }
  if (settlementOptions.length) filter.settlementOption = { $in: settlementOptions };

  const parseDate = (value, name) => {
    if (value === undefined || value === '') return null;
    if (typeof value !== 'string' || !/^\d{4}-\d{2}-\d{2}$/.test(value)) {
      throw new ApiError(400, `${name} must be a date in YYYY-MM-DD format`);
    }

    const date = new Date(`${value}T00:00:00.000Z`);
    if (Number.isNaN(date.getTime()) || date.toISOString().slice(0, 10) !== value) {
      throw new ApiError(400, `${name} must be a valid date`);
    }
    return date;
  };
  const dateFrom = parseDate(req.query.dateFrom, 'dateFrom');
  const dateTo = parseDate(req.query.dateTo, 'dateTo');
  if (dateFrom && dateTo && dateFrom > dateTo) {
    throw new ApiError(400, 'dateFrom must be on or before dateTo');
  }
  if (dateFrom || dateTo) {
    filter.createdAt = {};
    if (dateFrom) filter.createdAt.$gte = dateFrom;
    if (dateTo) filter.createdAt.$lt = new Date(dateTo.getTime() + 24 * 60 * 60 * 1000);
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

export const getFinancialRecord = asyncHandler(async (req, res) => {
  if (!mongoose.isValidObjectId(req.params.id)) {
    throw new ApiError(400, 'Invalid financial record id');
  }

  const record = await FinancialRecord.findById(req.params.id)
    .select('request student amount settlementOption method status reference gatewayTransactionId installment paidAt confirmedAt reversal history createdAt')
    .populate('student', 'fullName student.studentId')
    .populate('request', 'reference requestDetails')
    .lean();

  if (!record) throw new ApiError(404, 'Financial record not found');
  res.json({ record });
});
