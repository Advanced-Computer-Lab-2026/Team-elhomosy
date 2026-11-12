import mongoose from 'mongoose';
import { ExtraHoursRequest, FinancialRecord, User, FINANCIAL_STATUSES, SETTLEMENT_OPTIONS } from '../models/index.js';
import { ROLES } from '../constants/enums.js';
import { ApiError } from '../utils/ApiError.js';
import { asyncHandler } from '../utils/asyncHandler.js';
import { escapeRegex, paging, studentSearch, toArray } from '../utils/query.js';
import { formatCairo, sendCsv } from '../services/m01-csv.js';

/**
 * MODULE 1 (Sprint 2), req 127: export filtered extra-hours financial records (Coordinator, Administrator).
 * The records belong to Module 3 (FinancialRecord) and are listed by Module 4 (reqs 98-100). This file only READS
 * them, with the SAME search and filters as Module 4's list, so the file matches what that page shows:
 *   search            student ID / name / email, extra-hours request ID or reference, transaction or deferred-charge reference
 *   status            pending | paid | failed | cancelled | outstanding | refunded
 *   settlementOption  pay_now | next_installment
 *   date              YYYY-MM-DD (the record's date)
 * Only the Module 1 owner edits this file.
 */

const EXPORT_LIMIT = 10000;
const DAY_MS = 24 * 60 * 60 * 1000;

const STATUS_LABELS = {
  pending: 'Pending',
  paid: 'Paid',
  failed: 'Failed',
  cancelled: 'Cancelled',
  outstanding: 'Outstanding',
  refunded: 'Refunded',
};
const SETTLEMENT_LABELS = { pay_now: 'Immediate payment', next_installment: 'Deferred to next installment' };
const METHOD_LABELS = { wallet: 'Wallet', gateway: 'Payment gateway' };

const RECORD_FIELDS =
  'request student amount settlementOption method status reference gatewayTransactionId installment paidAt confirmedAt reversal createdAt';

function parseDay(value) {
  if (value === undefined || value === '') return null;
  if (typeof value !== 'string' || !/^\d{4}-\d{2}-\d{2}$/.test(value)) throw new ApiError(400, 'date must be a date in YYYY-MM-DD format');
  const date = new Date(`${value}T00:00:00.000Z`);
  if (Number.isNaN(date.getTime()) || date.toISOString().slice(0, 10) !== value) throw new ApiError(400, 'date must be a valid date');
  return date;
}

/** Same rules as Module 4's listFinancialRecords (reqs 99, 100). */
async function financialFilter(q) {
  const filter = {};
  const search = typeof q.search === 'string' ? q.search.trim() : '';

  if (search) {
    const reference = new RegExp(escapeRegex(search), 'i');
    const [students, requests] = await Promise.all([
      User.find({ role: ROLES.STUDENT, ...studentSearch(search) }).select('_id').lean(),
      ExtraHoursRequest.find({
        $or: [{ reference }, ...(mongoose.isValidObjectId(search) ? [{ _id: new mongoose.Types.ObjectId(search) }] : [])],
      })
        .select('_id')
        .lean(),
    ]);
    filter.$or = [
      { reference },
      { gatewayTransactionId: reference },
      { student: { $in: students.map((s) => s._id) } },
      { request: { $in: requests.map((r) => r._id) } },
    ];
  }

  const statuses = toArray(q.status) ?? [];
  if (statuses.some((s) => !Object.values(FINANCIAL_STATUSES).includes(s))) throw new ApiError(400, 'Invalid financial record status');
  if (statuses.length) filter.status = { $in: statuses };

  const options = toArray(q.settlementOption) ?? [];
  if (options.some((o) => !Object.values(SETTLEMENT_OPTIONS).includes(o))) throw new ApiError(400, 'Invalid settlement option');
  if (options.length) filter.settlementOption = { $in: options };

  const day = parseDay(q.date);
  if (day) filter.createdAt = { $gte: day, $lt: new Date(day.getTime() + DAY_MS) };

  return filter;
}

const findRecords = (filter) =>
  FinancialRecord.find(filter)
    .select(RECORD_FIELDS)
    .populate('student', 'fullName email student.studentId')
    .populate('request', 'reference requestDetails')
    .sort({ createdAt: -1, _id: -1 });

/**
 * Preview for the export page: GET /api/auth/financial-records/export/preview?search=&status=&settlementOption=&date=&page=&limit=
 * Returns { items, total, page, limit, totalAmount } so the user sees exactly which records the file will hold.
 */
export const previewFinancialExport = asyncHandler(async (req, res) => {
  const { page, limit, skip } = paging(req.query);
  const filter = await financialFilter(req.query);
  const [items, total, sums] = await Promise.all([
    findRecords(filter).skip(skip).limit(limit).lean(),
    FinancialRecord.countDocuments(filter),
    FinancialRecord.aggregate([{ $match: filter }, { $group: { _id: null, amount: { $sum: '$amount' } } }]),
  ]);
  res.json({ items, total, page, limit, totalAmount: sums[0]?.amount ?? 0 });
});

/**
 * Req 127: GET /api/auth/financial-records/export?search=&status=&settlementOption=&date=  -> CSV file (all matching rows).
 */
export const exportFinancialRecords = asyncHandler(async (req, res) => {
  const filter = await financialFilter(req.query);
  const total = await FinancialRecord.countDocuments(filter);
  if (total > EXPORT_LIMIT) throw new ApiError(400, `Too many records to export (${total}). Narrow the filters to ${EXPORT_LIMIT} or fewer.`);
  const rows = await findRecords(filter).lean();

  sendCsv(
    res,
    'financial-records',
    [
      { header: 'Record date (Cairo)', value: (r) => formatCairo(r.createdAt) },
      { header: 'Reference', value: (r) => r.reference },
      { header: 'Student ID', value: (r) => r.student?.student?.studentId ?? '' },
      { header: 'Student name', value: (r) => r.student?.fullName ?? '' },
      { header: 'Student email', value: (r) => r.student?.email ?? '' },
      { header: 'Extra-hours request', value: (r) => r.request?.reference ?? String(r.request?._id ?? '') },
      { header: 'Request details', value: (r) => r.request?.requestDetails ?? '' },
      { header: 'Amount (EGP)', value: (r) => r.amount },
      { header: 'Settlement option', value: (r) => SETTLEMENT_LABELS[r.settlementOption] ?? r.settlementOption },
      { header: 'Payment method', value: (r) => METHOD_LABELS[r.method] ?? '' },
      { header: 'Status', value: (r) => STATUS_LABELS[r.status] ?? r.status },
      { header: 'Gateway transaction ID', value: (r) => r.gatewayTransactionId ?? '' },
      { header: 'Installment', value: (r) => r.installment?.label ?? '' },
      { header: 'Installment due date', value: (r) => (r.installment?.dueDate ? formatCairo(r.installment.dueDate).slice(0, 10) : '') },
      { header: 'Paid at (Cairo)', value: (r) => formatCairo(r.paidAt) },
      { header: 'Confirmed at (Cairo)', value: (r) => formatCairo(r.confirmedAt) },
      { header: 'Reversal', value: (r) => (r.reversal ? (r.reversal.kind === 'refund' ? 'Refund' : 'Cancellation') : '') },
      { header: 'Reversal date (Cairo)', value: (r) => formatCairo(r.reversal?.at) },
      { header: 'Reversal reason', value: (r) => r.reversal?.reason ?? '' },
    ],
    rows
  );
});
