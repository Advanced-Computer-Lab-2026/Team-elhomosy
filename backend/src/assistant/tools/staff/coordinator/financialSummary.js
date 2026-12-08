import { defineTool, CARD, ACTION_TYPES } from '../../../contracts.js';
import { ApiError } from '../../../../utils/ApiError.js';
import { ROLES } from '../../../../constants/enums.js';
import { FinancialRecord, FINANCIAL_STATUSES, SETTLEMENT_OPTIONS } from '../../../../models/index.js';
import { egp } from '../shared/extraHours.js';

/**
 * Hey Slotify staff tool: extra-hours financial records in totals (brief 9.8). Req 98: "Each record shows the student,
 * request, amount, settlement option, transaction or deferred-charge reference, relevant date and status." Coordinator and
 * Administrator (the Financial records page, /financial-records, allows both). Never returns gateway ids, amounts in other
 * currencies or anything about cards (none are stored, req 91). READ-ONLY.
 */

const STATUS_WORDS = { paid: 'Paid', outstanding: 'Deferred (outstanding)', refunded: 'Refunded', cancelled: 'Cancelled', failed: 'Failed', pending: 'Pending' };
const OPTION_WORDS = { pay_now: 'Immediate payment', next_installment: 'Deferred to next installment' };
const DATE = '^\\d{4}-\\d{2}-\\d{2}$';

/** Pure: the date filter on createdAt; dates are whole days in Africa/Cairo ("to" inclusive). */
export function dateRange(from, to) {
  const cairo = (ymd, end) => {
    // the Cairo offset of that day (+2 or +3 in summer), from Intl, never a fixed number
    const probe = new Date(`${ymd}T12:00:00Z`);
    const hour = Number(new Intl.DateTimeFormat('en-US', { timeZone: 'Africa/Cairo', hour: '2-digit', hourCycle: 'h23' }).format(probe));
    const offsetH = hour - 12;
    const t = Date.parse(`${ymd}T${end ? '23:59:59.999' : '00:00:00.000'}Z`) - offsetH * 3600 * 1000;
    return new Date(t);
  };
  const range = {};
  if (from) range.$gte = cairo(from, false);
  if (to) range.$lte = cairo(to, true);
  if (from && to && range.$gte > range.$lte) throw new ApiError(400, '"from" must be on or before "to"');
  return Object.keys(range).length ? { createdAt: range } : {};
}

export default defineTool({
  name: 'coordinator_financial_summary',
  description:
    'Totals of the extra-hours financial records (req 98): how many and how much (EGP) are paid, deferred (outstanding), refunded, ' +
    'cancelled, failed or pending, optionally between two dates (YYYY-MM-DD, Cairo days), for one settlement option or status, ' +
    'with the 5 latest records. Use it for "how much was paid this month", "how many deferred charges are outstanding".',
  roles: [ROLES.COORDINATOR, ROLES.ADMIN],
  input: {
    type: 'object',
    properties: {
      from: { type: 'string', pattern: DATE },
      to: { type: 'string', pattern: DATE },
      settlementOption: { type: 'string', enum: Object.values(SETTLEMENT_OPTIONS) },
      status: { type: 'string', enum: Object.values(FINANCIAL_STATUSES) },
    },
    additionalProperties: false,
  },

  async run(input, user) {
    if (![ROLES.COORDINATOR, ROLES.ADMIN].includes(user?.role)) throw new ApiError(403, 'Financial records are for the Coordinator and the Administrator'); // the registry checks too
    const match = {
      ...dateRange(input.from, input.to),
      ...(input.settlementOption && { settlementOption: input.settlementOption }),
      ...(input.status && { status: input.status }),
    };
    const [groups, latest] = await Promise.all([
      FinancialRecord.aggregate([{ $match: match }, { $group: { _id: '$status', count: { $sum: 1 }, amount: { $sum: '$amount' } } }]),
      FinancialRecord.find(match, 'reference amount settlementOption status createdAt paidAt student request')
        .populate('student', 'fullName student.studentId')
        .populate('request', 'reference')
        .sort({ createdAt: -1 })
        .limit(5)
        .lean(),
    ]);
    const totals = Object.fromEntries(Object.values(FINANCIAL_STATUSES).map((s) => [s, { count: 0, amount: 0 }]));
    for (const g of groups) if (totals[g._id]) totals[g._id] = { count: g.count, amount: g.amount };
    const count = groups.reduce((n, g) => n + g.count, 0);
    const scope = [input.from && `from ${input.from}`, input.to && `to ${input.to}`, input.settlementOption && OPTION_WORDS[input.settlementOption], input.status && STATUS_WORDS[input.status]].filter(Boolean).join(', ');
    const parts = Object.entries(totals).filter(([, t]) => t.count).map(([s, t]) => `${STATUS_WORDS[s]} ${t.count} (${egp(t.amount)})`);
    const date = (d) => (d ? new Date(d).toLocaleDateString('en-GB', { timeZone: 'Africa/Cairo', day: 'numeric', month: 'short', year: 'numeric' }) : null);
    return {
      summary: count ? `${count} financial records${scope ? ` (${scope})` : ''}: ${parts.join(', ')}.` : `No financial records${scope ? ` (${scope})` : ''}.`,
      data: {
        filter: { from: input.from ?? null, to: input.to ?? null, settlementOption: input.settlementOption ?? null, status: input.status ?? null },
        records: count,
        totals,
        latest: latest.map((r) => ({
          reference: r.reference,
          request: r.request?.reference ?? null,
          student: r.student ? `${r.student.fullName} (${r.student.student?.studentId ?? ''})` : null,
          amount: r.amount,
          settlementOption: OPTION_WORDS[r.settlementOption] ?? r.settlementOption,
          status: STATUS_WORDS[r.status] ?? r.status,
          date: date(r.paidAt ?? r.createdAt),
        })),
      },
      cards: [
        { type: CARD.STAT, title: 'Extra-hours payments', items: Object.entries(totals).filter(([, t]) => t.count).map(([s, t]) => ({ label: STATUS_WORDS[s], value: egp(t.amount), hint: `${t.count} records` })) },
        ...(latest.length ? [{ type: CARD.LIST, title: 'Latest records', items: latest.map((r) => ({ label: `${r.reference} · ${egp(r.amount)}`, detail: `${r.student?.fullName ?? ''} · ${OPTION_WORDS[r.settlementOption] ?? r.settlementOption} · ${date(r.paidAt ?? r.createdAt)}`, status: STATUS_WORDS[r.status] ?? r.status })) }] : []),
      ],
      actions: [{ type: ACTION_TYPES.OPEN, label: 'Open financial records', to: '/financial-records' }],
    };
  },
});
