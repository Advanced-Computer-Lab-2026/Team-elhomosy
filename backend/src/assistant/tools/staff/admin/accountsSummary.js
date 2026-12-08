import { defineTool, CARD, ACTION_TYPES } from '../../../contracts.js';
import { ApiError } from '../../../../utils/ApiError.js';
import { ROLES, ROLE_VALUES } from '../../../../constants/enums.js';
import { User } from '../../../../models/index.js';

/**
 * Hey Slotify staff tool: accounts in numbers (brief 10.6). Req 10: "Deactivation prevents login without deleting the user's
 * academic, scheduling or audit history." Reqs 11 / 12: advisors in and out of the advising system. At most 10 names, never
 * an email list. READ-ONLY.
 */
const MAX_NAMES = 10;

export default defineTool({
  name: 'admin_accounts_summary',
  description:
    'Accounts per role (student, advisor, coordinator, admin), active and deactivated, advisors in and out of the advising system, and ' +
    'up to 10 deactivated accounts by name. Use it for "how many accounts are deactivated", "how many advisors are in the advising system".',
  roles: [ROLES.ADMIN],
  input: { type: 'object', properties: {}, additionalProperties: false },
  async run(_input, user) {
    if (user?.role !== ROLES.ADMIN) throw new ApiError(403, 'Account summaries are for the Administrator'); // the registry checks too
    const [groups, advisorGroups, deactivated] = await Promise.all([
      User.aggregate([{ $group: { _id: { role: '$role', active: '$isActive' }, count: { $sum: 1 } } }]),
      User.aggregate([{ $match: { role: ROLES.ADVISOR, isActive: true } }, { $group: { _id: { $ifNull: ['$advisor.inAdvisingSystem', false] }, count: { $sum: 1 } } }]),
      User.find({ isActive: false }, 'fullName role').sort({ fullName: 1 }).limit(MAX_NAMES).lean(),
    ]);
    const perRole = Object.fromEntries(ROLE_VALUES.map((r) => [r, { active: 0, deactivated: 0 }]));
    for (const g of groups) if (perRole[g._id.role]) perRole[g._id.role][g._id.active === false ? 'deactivated' : 'active'] += g.count;
    const totalDeactivated = Object.values(perRole).reduce((n, r) => n + r.deactivated, 0);
    const inSystem = advisorGroups.find((g) => g._id === true)?.count ?? 0;
    const outSystem = advisorGroups.find((g) => g._id === false)?.count ?? 0;
    return {
      summary: `${ROLE_VALUES.map((r) => `${perRole[r].active} active ${r}${perRole[r].active === 1 ? '' : 's'}`).join(', ')}; ${totalDeactivated} deactivated${deactivated.length ? ` (${deactivated.map((d) => `${d.fullName}, ${d.role}`).join('; ')}${totalDeactivated > deactivated.length ? '; …' : ''})` : ''}. Active advisors: ${inSystem} in the advising system, ${outSystem} not.`,
      data: { perRole, deactivated: { total: totalDeactivated, names: deactivated.map((d) => ({ name: d.fullName, role: d.role })) }, advisors: { inAdvisingSystem: inSystem, notInAdvisingSystem: outSystem } },
      cards: [{ type: CARD.STAT, title: 'Accounts', items: [...ROLE_VALUES.map((r) => ({ label: r[0].toUpperCase() + r.slice(1), value: perRole[r].active, hint: `${perRole[r].deactivated} deactivated` })), { label: 'Advisors in the advising system', value: inSystem, hint: `${outSystem} not` }] }],
      actions: [{ type: ACTION_TYPES.OPEN, label: 'Open user accounts', to: '/user-accounts' }],
    };
  },
});
