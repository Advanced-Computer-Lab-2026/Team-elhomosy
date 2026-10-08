import mongoose from 'mongoose';
import { User } from '../../models/User.js';
import { Term } from '../../models/Term.js';
import { AcademicRecord } from '../../models/AcademicRecord.js';
import { CourseOffering } from '../../models/CourseOffering.js';
import { StudentSchedule } from '../../models/StudentSchedule.js';

/**
 * MODULE 9 SEED: Advising Student Schedule
 * Creates a processed advising schedule for Seif Abdelrahman.
 */
export default async function seedM09() {
  console.log('Seeding Module 9: Student Schedules...');

  const studentEmail = 'seif.abdelrahman@student.guc.edu.eg';
  const student = await User.findOne({ email: studentEmail });
  if (!student) throw new Error(`Student not found: ${studentEmail}`);

  const currentTerm = await Term.findOne({ isCurrent: true });
  if (!currentTerm) throw new Error('Current academic term not defined.');

  // 1. Find 'in_progress' records for the current term
  const records = await AcademicRecord.find({
    student: student._id,
    academicYear: currentTerm.academicYear,
    season: currentTerm.season,
    status: 'in_progress'
  }).populate('course');

  if (!records || records.length === 0) {
    throw new Error(`No in_progress records found for student ${studentEmail} in the current term.`);
  }

  const entries = [];
  const occupiedSlots = new Set();

  // Course codes to seed: CSEN 501 and MATH 501
  const targets = ['CSEN 501', 'MATH 501'];

  for (const code of targets) {
    const record = records.find(r => r.course?.code === code || r.courseCode === code);
    if (!record) throw new Error(`Course ${code} not found in in_progress records for ${studentEmail}`);

    const courseId = record.course?._id || record._id;

    // Find published offering for this course and term
    const offering = await CourseOffering.findOne({
      course: courseId,
      term: currentTerm._id,
      isPublished: true
    });

    if (!offering) throw new Error(`No published offering found for course ${code} in the current term.`);

    // Helper to pick a group and avoid clashes
    const pickGroup = async (type) => {
      // Prefer high group numbers
      const groups = offering.groups
        .filter(g => g.type === type)
        .sort((a, b) => b.groupNumber - a.groupNumber);

      for (const group of groups) {
        const hasClash = group.sessions.some(s => occupiedSlots.has(`${s.day}-${s.startTime}`));
        if (!hasClash) {
          // Atomic update for capacity
          const updated = await CourseOffering.updateOne(
            {
              _id: offering._id,
              'groups._id': group._id,
              'groups.assignedCount': { $lt: group.maxCapacity }
            },
            { $inc: { 'groups.$.assignedCount': 1 } }
          );

          if (updated.modifiedCount === 1) {
            group.sessions.forEach(s => occupiedSlots.add(`${s.day}-${s.startTime}`));
            return group._id;
          }
        }
      }
      throw new Error(`Could not find available ${type} group for ${code} without clashes or capacity.`);
    };

    const lectureGroup = await pickGroup('lecture');
    const tutorialGroup = await pickGroup('tutorial');
    let labGroup = null;
    if (code === 'CSEN 501') {
      labGroup = await pickGroup('lab');
    }

    entries.push({
      offering: offering._id,
      course: courseId,
      lectureGroup,
      tutorialGroup,
      labGroup
    });
  }

  // Create or update StudentSchedule
  await StudentSchedule.findOneAndUpdate(
    { student: student._id, term: currentTerm._id },
    {
      kind: 'advising',
      template: null,
      status: 'processed',
      entries: entries,
      processedAt: new Date()
    },
    { upsert: true }
  );

  console.log(`Successfully seeded processed advising schedule for ${studentEmail}`);
}
