import coordinatorWorkQueue from './coordinator/workQueue.js';
import coordinatorRequestBrief from './coordinator/requestBrief.js';
import coordinatorDraftDecisionNote from './coordinator/draftDecisionNote.js';
import advisorWorkQueue from './advisor/workQueue.js';
import advisorStudentBrief from './advisor/studentBrief.js';
import advisorDraftIssues from './advisor/draftIssues.js';
import adminTermReadiness from './admin/termReadiness.js';
import staffDeadlines from './staff/deadlines.js';

/**
 * Staff tools for "Hey Slotify" (advisor_ / coordinator_ / admin_ / staff_). Owner: Person B.
 * Each entry comes from defineTool() in ../../contracts.js; the registry merges this list with tools/student.
 */
export default [coordinatorWorkQueue, coordinatorRequestBrief, coordinatorDraftDecisionNote, advisorWorkQueue, advisorStudentBrief, advisorDraftIssues, adminTermReadiness, staffDeadlines];
