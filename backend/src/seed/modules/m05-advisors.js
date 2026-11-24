import { User, AdvisorAssignment, AdvisorMembershipLog } from '../../models/index.js';

/**
 * Seed data for Advisor Management (Module 5). Only this module's owner edits this file.
 * ctx = { users, advisors, advisingStudents, normalStudents, admin, coordinator, courses, courseByCode, terms, currentTerm }
 *
 * The base seed already sets who is in the advising system (User.advisor.inAdvisingSystem) and each advising
 * student's CURRENT advisor (User.student.assignedAdvisor). This file adds the HISTORY behind that state:
 *  - AdvisorMembershipLog: one 'added' row per advisor in the system (reqs 11, 12)
 *  - AdvisorAssignment: one 'assigned' row per assigned student (req 14), plus one earlier reassignment
 *    (EARLIER_ADVISOR below) so the advisor-history table on the details page (req 53) shows a real example.
 *
 * Left untouched on purpose (live demo): Dr. Laila Samir and Dr. Tarek Nabil are NOT in the system (req 11),
 * Nada Essam has NO advisor (req 14). (Mostafa Gamal has Dr. Ahmed Mansour, for the extra-hours demo, reqs 83 and 87.)
 */

// Student full name -> the advisor they had BEFORE their current one (by advisor full name).
const EARLIER_ADVISOR = {
  'Youssef Ibrahim': 'Dr. Mariam Khaled',
};

const DAY = 24 * 60 * 60 * 1000;
const daysAgo = (n) => new Date(Date.now() - n * DAY);

export default async function seed(ctx) {
  const { coordinator, advisors, advisingStudents } = ctx;
  const advisorByName = Object.fromEntries(advisors.map((a) => [a.fullName, a]));

  // ---- Advisors added to the advising system (60 days ago, by the coordinator) ----
  const inSystem = advisors.filter((a) => a.advisor?.inAdvisingSystem);
  const addedAt = daysAgo(60);
  await AdvisorMembershipLog.insertMany(
    inSystem.map((a) => ({ advisor: a._id, action: 'added', performedBy: coordinator._id, createdAt: addedAt }))
  );
  // Same date on the advisor itself, so "Added on" (Advisors page) matches the log row.
  await User.updateMany({ _id: { $in: inSystem.map((a) => a._id) } }, { $set: { 'advisor.addedAt': addedAt } });

  // ---- Assignment history for every student who currently has an advisor ----
  const rows = [];
  for (const s of advisingStudents) {
    const current = s.student.assignedAdvisor;
    if (!current) continue;

    const earlierName = EARLIER_ADVISOR[s.fullName];
    if (earlierName) {
      const earlier = advisorByName[earlierName];
      if (!earlier) throw new Error(`Module 5 seed: advisor "${earlierName}" is not in seed/data/users.js`);
      rows.push(
        { student: s._id, advisor: earlier._id, previousAdvisor: null, action: 'assigned', performedBy: coordinator._id, createdAt: daysAgo(45) },
        {
          student: s._id,
          advisor: current,
          previousAdvisor: earlier._id,
          action: 'reassigned',
          reason: 'Balancing advisor workload',
          performedBy: coordinator._id,
          createdAt: daysAgo(20),
        }
      );
    } else {
      rows.push({ student: s._id, advisor: current, previousAdvisor: null, action: 'assigned', performedBy: coordinator._id, createdAt: daysAgo(45) });
    }
  }
  await AdvisorAssignment.insertMany(rows);
}
