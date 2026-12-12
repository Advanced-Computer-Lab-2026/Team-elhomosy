import coordinatorWorkQueue from './coordinator/workQueue.js';
import coordinatorRequestBrief from './coordinator/requestBrief.js';
import coordinatorDraftDecisionNote from './coordinator/draftDecisionNote.js';
import advisorWorkQueue from './advisor/workQueue.js';
import advisorStudentBrief from './advisor/studentBrief.js';
import advisorDraftIssues from './advisor/draftIssues.js';
import adminTermReadiness from './admin/termReadiness.js';
import adminWorkQueue from './admin/workQueue.js';
import adminOfferingIssues from './admin/offeringIssues.js';
import adminCatalogueGaps from './admin/catalogueGaps.js';
import adminImportHelp from './admin/importHelp.js';
import adminAccountsSummary from './admin/accountsSummary.js';
import adminImpactCheck from './admin/impactCheck.js';
import adminSystemOverview from './admin/systemOverview.js';
import staffDeadlines from './staff/deadlines.js';
import advisorTodayBriefing from './advisor/todayBriefing.js';
import advisorFindStudents from './advisor/findStudents.js';
import advisorPreferencesSummary from './advisor/preferencesSummary.js';
import advisorCourseSuggestions from './advisor/courseSuggestions.js';
import advisorExtraHoursCheck from './advisor/extraHoursCheck.js';
import advisorDraftRemovalReason from './advisor/draftRemovalReason.js';
import advisorRemovalPropose from './advisor/removalPropose.js';
import advisorGraduationCheck from './advisor/graduationCheck.js';
import coordinatorTodayBriefing from './coordinator/todayBriefing.js';
import coordinatorPendingDecisions from './coordinator/pendingDecisions.js';
import coordinatorUnassignedStudents from './coordinator/unassignedStudents.js';
import coordinatorCapacityHotspots from './coordinator/capacityHotspots.js';
import coordinatorFinancialSummary from './coordinator/financialSummary.js';
import coordinatorActivityLookup from './coordinator/activityLookup.js';
import coordinatorAdvisorOverview from './coordinator/advisorOverview.js';

/**
 * Staff tools for "Hey Slotify" (advisor_ / coordinator_ / admin_ / staff_). Owner: Person B.
 * Each entry comes from defineTool() in ../../contracts.js; the registry merges this list with tools/student.
 */
export default [
  coordinatorWorkQueue, coordinatorRequestBrief, coordinatorDraftDecisionNote,
  coordinatorTodayBriefing, coordinatorPendingDecisions, coordinatorUnassignedStudents, coordinatorCapacityHotspots,
  coordinatorFinancialSummary, coordinatorActivityLookup, coordinatorAdvisorOverview,
  advisorWorkQueue, advisorStudentBrief, advisorDraftIssues,
  advisorTodayBriefing, advisorFindStudents, advisorPreferencesSummary, advisorCourseSuggestions,
  advisorExtraHoursCheck, advisorDraftRemovalReason, advisorRemovalPropose, advisorGraduationCheck,
  adminTermReadiness, adminWorkQueue, adminOfferingIssues, adminCatalogueGaps, adminImportHelp,
  adminAccountsSummary, adminImpactCheck, adminSystemOverview,
  staffDeadlines,
];
