/**
 * DEMO DATA for the Demand Forecast (Module 7). Additive and reversible: it never wipes or reseeds anything and changes no
 * existing student record. It ADDS realistic students with their term-by-term history (see demoCohorts.js; their IDs look like 58-7xxxx)
 * so the real groups fill up and the forecast can measure take-up rates from the past.
 *
 * Why it exists: with the normal seed every course has plenty of seats, so the forecast says "Enough" everywhere and the new
 * screens have nothing to show. This script builds ONE complete scenario in the term being prepared (Spring 2026/2027 with
 * the normal seed), so every part of the feature can be seen and explained:
 *
 *   MNGT 601   published  SHORT   its lecture seats are lowered (it has the most expected students)
 *   RPW 401    draft      SHORT   a new draft offering: students need it but it had no offering and too few seats
 *   CSEN 603   draft      TIGHT   its lab seats are lowered (an existing draft)
 *   DE 404     published  TIGHT   a new published offering, nearly full
 *   CSEN 1130  draft      ENOUGH  an elective (a guess with a wide range: low confidence), plenty of seats
 *   + "last Spring" offerings for the first four, so each card shows "Last Spring: 9 of 10 seats used"
 *   + every other course that students need but has no offering (COMM 401, CSEN 601...) stays NOT offered: use the
 *     "New offering" pop-up on them to see the expected-demand hint and the suggested group sizes
 *
 * Demo students: about 120 made-up but realistic students (names, IDs, GPA, hours) in CS and DMET semesters 5, 9 and 10, a few of
 * them advising students, each with a full term-by-term transcript (see demoCohorts.js). Because of that history the forecast can
 * MEASURE how many advising students take what is recommended and how popular each elective is, instead of using 0.9 and 0.35.
 * Next term they push several courses (the numbers are in the "Done" line this script prints), for example the labs of
 * CSEN 1002 and CSEN 603, the tutorials of CSEN 1001 and HUMA 1001 and the lecture of MNGT 601, with the seats as the seed made them.
 *
 * Everything it changes or creates is remembered in a temp file, so `--reset` puts it all back (capacities restored, the
 * offerings it created removed). The seat counts it writes for last Spring are demo numbers, like the seed's own.
 *
 *   cd backend
 *   node scripts/demoDemandForecast.js            build the scenario (tell the team first: the database is shared)

 *   node scripts/demoDemandForecast.js --students-only [--dry-run]   ONLY add the students (safe on a shared database)
 *   node scripts/demoDemandForecast.js --status   what the forecast says right now
 *   node scripts/demoDemandForecast.js --reset    undo everything this script did
 */
import fs from 'node:fs';
import os from 'node:os';
import path from 'node:path';
import mongoose from 'mongoose';
import { connectDB, disconnectDB } from '../src/config/db.js';
import { AcademicRecord, Course, CourseOffering, ScheduleTemplate, Term } from '../src/models/index.js';
import { removeCohorts, saveCohorts } from './demoCohorts.js';
import { forecastForTerm, planningTerm } from '../src/services/demandForecast.js';
import { makeAllocator, sessionsPerWeek } from '../src/seed/modules/m07-offerings.js';
import { usedRooms } from './demoMandatoryOfferings.js';

let BACKUP; // one undo file PER DATABASE (set after connecting), so a private copy never mixes with the shared one
const mode = process.argv[2] ?? '';
const TYPES = ['lecture', 'tutorial', 'lab'];

// state = what the forecast should say ('natural' = the demo students already decide it: seats are left alone); create = the offering does not exist yet and is created here
const PLAN = [
  { code: 'MNGT 601', state: 'short', history: true },
  { code: 'RPW 401', state: 'short', history: true, create: { published: false } },
  { code: 'CSEN 603', state: 'natural', history: true }, // lab: 40 seats, about 45 students
  { code: 'DE 404', state: 'tight', history: true, create: { published: true } },
  { code: 'CSEN 1130', state: 'enough', create: { published: false, seats: 30 } },
  { code: 'CSEN 1002', state: 'natural', history: true }, // lab: 40 seats, about 46 students
  { code: 'CSEN 1001', state: 'natural' }, // tutorials: 50 seats, about 46 students
  { code: 'HUMA 1001', state: 'natural' },
];

const seatsFor = (state, expected) => (state === 'short' ? Math.max(1, Math.floor(expected * 0.6)) : state === 'tight' ? Math.ceil(expected / 0.9) : Math.max(10, expected * 3));

/** The groups of a new offering: one group per type the course has hours for, each with `seats` seats. */
function groupsFor(course, seats, allocator) {
  const groups = [];
  for (const type of TYPES) {
    const hours = course[`${type}Hours`] ?? 0;
    if (hours <= 0) continue;
    const sessions = [];
    for (let i = 0; i < sessionsPerWeek(hours); i += 1) {
      if (i > 0) allocator.skipToNextDay(); // a group's second session is on another day
      sessions.push(allocator.next(type));
    }
    groups.push({ type, groupNumber: 1, sessions, maxCapacity: seats, assignedCount: 0 });
  }
  return groups;
}

await connectDB();
BACKUP = path.join(os.tmpdir(), `acl-demand-forecast-backup-${mongoose.connection.name}.json`);
// never write to the team's shared database by accident (a missing MONGO_URI points here): it needs an explicit flag
if (mongoose.connection.name === 'acl_team' && mode !== '--status' && !process.argv.includes('--dry-run') && !process.argv.includes('--shared')) {
  await disconnectDB();
  console.error('Refusing to write to "acl_team", the database the whole team shares. Use your own database (set MONGO_URI), or add --shared if the team agreed.');
  process.exit(1);
}
try {
  const term = await planningTerm();
  if (!term) throw new Error('There is no term yet.');

  if (mode === '--reset') {
    const gone = await removeCohorts();
    if (gone) console.log(`Removed ${gone} demo students and their records.`);
    if (!fs.existsSync(BACKUP)) {
      console.log('No offering or seat changes to undo (no backup file).');
    } else {
      const saved = JSON.parse(fs.readFileSync(BACKUP, 'utf8'));
      for (const g of saved.capacities) await CourseOffering.updateOne({ _id: g.offering, 'groups._id': g.group }, { $set: { 'groups.$.maxCapacity': g.maxCapacity } });
      let removed = 0;
      for (const id of saved.created) {
        const o = await CourseOffering.findById(id);
        if (!o) continue;
        const used = (await ScheduleTemplate.exists({ 'entries.offering': id })) || (!saved.history.includes(id) && o.groups.some((g) => (g.assignedCount ?? 0) > 0));
        if (used) {
          console.log(`Kept ${id}: students or a template already use it.`);
          continue;
        }
        await o.deleteOne();
        removed += 1;
      }
      fs.unlinkSync(BACKUP);
      console.log(`Undone for ${saved.term}: ${saved.capacities.length} capacities restored, ${removed} demo offerings removed.`);
    }
  } else if (mode === '--students-only') {
    // The safe way on a shared database: ONLY adds the demo students and their records. It changes no offering, seat, advisor or existing student.
    const dry = process.argv.includes('--dry-run');
    const r = await saveCohorts({ currentTerm: await Term.findOne({ isCurrent: true }), dryRun: dry });
    console.log(dry ? `DRY RUN, nothing written: would add ${r.students} students (${r.advising} advising) with ${r.records} records. ${r.existing} users exist and stay untouched.` : `Added ${r.students} demo students (${r.advising} advising) with ${r.records} records. Nothing else was changed. Undo: node scripts/demoDemandForecast.js --reset`);
  } else if (mode === '--status') {
    const f = await forecastForTerm(term);
    console.log(`${term.name}: ${JSON.stringify(f.totals)}   (live: ${f.live})`);
    for (const c of f.courses.filter((x) => x.outlook && x.outlook.status !== 'enough')) console.log(`  ${c.outlook.status.padEnd(6)} ${c.code.padEnd(10)} ${c.isPublished ? 'published' : 'draft    '} expected ${c.expected} (${c.low}-${c.high}), short by ${c.outlook.shortBy}`);
    console.log(`  not offered but needed: ${f.notOffered.map((n) => `${n.code} (${n.expected})`).join(', ') || 'none'}`);
  } else if (mode === '') {
    if (fs.existsSync(BACKUP)) {
      // a backup left over from a database that was seeded again points at offerings that no longer exist: drop it
      const old = JSON.parse(fs.readFileSync(BACKUP, 'utf8'));
      const alive = old.created?.length ? await CourseOffering.exists({ _id: { $in: old.created } }) : old.capacities?.length ? await CourseOffering.exists({ _id: old.capacities[0].offering }) : null;
      if (alive) throw new Error('The demo is already built. Run with --reset first, or --status to look.');
      fs.unlinkSync(BACKUP);
      console.log('Ignored an old backup file (the database was seeded again since).');
    }
    const added = await saveCohorts({ currentTerm: await Term.findOne({ isCurrent: true }) });
    console.log(`Added ${added.students} demo students (${added.advising} advising) with ${added.records} course records, term by term.`);
    const before = await forecastForTerm(term);
    const saved = { term: term.name, capacities: [], created: [], history: [] };
    const previous = await Term.findOne({ season: term.season, academicYear: `${Number(term.academicYear.slice(0, 4)) - 1}/${term.academicYear.slice(0, 4)}` });
    const termOfferings = await CourseOffering.find({ term: term._id }).lean();
    const allocator = makeAllocator([...usedRooms(termOfferings)]);
    const pastAllocator = previous ? makeAllocator([...usedRooms(await CourseOffering.find({ term: previous._id }).lean())]) : null;

    for (const item of PLAN) {
      const row = before.courses.find((c) => c.code === item.code);
      const course = await Course.findOne({ code: item.code }).lean();
      if (!course || !row || row.expected < 2) {
        console.log(`Skipped ${item.code}: the forecast expects almost nobody for it right now.`);
        continue;
      }
      const seats = item.create?.seats ?? seatsFor(item.state, row.expected);
      let offering = await CourseOffering.findOne({ course: course._id, term: term._id });

      if (item.state === 'natural') {
        console.log(`${(row.outlook?.status ?? 'none').toUpperCase().padEnd(6)} ${item.code}: expected ${row.expected}, seats as seeded (the demo students decide it)`);
      } else if (offering) {
        // an existing offering: lower the seats of the tightest type, never below the students already assigned
        const type = row.outlook?.type ?? TYPES.find((t) => offering.groups.some((g) => g.type === t));
        const groups = offering.groups.filter((g) => g.type === type);
        const each = Math.ceil(seats / groups.length);
        for (const g of groups) {
          saved.capacities.push({ offering: String(offering._id), group: String(g._id), maxCapacity: g.maxCapacity });
          await CourseOffering.updateOne({ _id: offering._id, 'groups._id': g._id }, { $set: { 'groups.$.maxCapacity': Math.max(g.assignedCount ?? 0, each) } });
        }
        console.log(`${item.state.toUpperCase().padEnd(6)} ${item.code}: expected ${row.expected}, ${type} seats ${groups.reduce((n, g) => n + g.maxCapacity, 0)} -> ${Math.max(each, 0) * groups.length}`);
      } else if (item.create) {
        offering = await CourseOffering.create({
          course: course._id,
          term: term._id,
          instructors: ['Dr. Demo Instructor'],
          eligibleGroups: (course.recommendedFor ?? []).map(({ major, semester }) => ({ major, semester })),
          isPublished: Boolean(item.create.published),
          groups: groupsFor(course, seats, allocator),
        });
        saved.created.push(String(offering._id));
        console.log(`${item.state.toUpperCase().padEnd(6)} ${item.code}: new ${item.create.published ? 'published' : 'draft'} offering, expected ${row.expected}, ${seats} seats per group`);
      }

      // last Spring: nearly full, so "Last Spring: 9 of 10 seats used" shows on the card
      if (item.history && previous && pastAllocator && !(await CourseOffering.exists({ course: course._id, term: previous._id }))) {
        // last Spring's real number of students (from the records); a rounded estimate only if there are none
        const real = await AcademicRecord.countDocuments({ courseCode: item.code, academicYear: previous.academicYear, season: previous.season, status: { $ne: 'in_progress' } });
        const used = real > 0 ? real : Math.max(1, Math.round(row.expected * 0.9));
        const past = await CourseOffering.create({
          course: course._id,
          term: previous._id,
          instructors: ['Dr. Demo Instructor'],
          eligibleGroups: (course.recommendedFor ?? []).map(({ major, semester }) => ({ major, semester })),
          isPublished: true,
          groups: groupsFor(course, used + 1, pastAllocator).map((g) => ({ ...g, assignedCount: used })),
        });
        saved.created.push(String(past._id));
        saved.history.push(String(past._id));
      }
    }

    fs.writeFileSync(BACKUP, JSON.stringify(saved));
    const after = await forecastForTerm(term);
    console.log(`\nDone for ${term.name}: ${JSON.stringify(after.totals)}. Not offered but needed: ${after.notOffered.slice(0, 6).map((n) => `${n.code} (${n.expected})`).join(', ')}`);
    console.log('Open Course Offerings, choose that term. Undo everything with: node scripts/demoDemandForecast.js --reset');
  } else {
    console.log('Use: node scripts/demoDemandForecast.js [--status | --reset]');
  }
} finally {
  await disconnectDB();
}
