/**
 * DEMO COHORTS for the Demand Forecast (Module 7): realistic students WITH their academic history.
 * Used only by scripts/demoDemandForecast.js. Nothing here runs by itself and nothing touches the team's seed files.
 *
 * Why real-looking history: the forecast now MEASURES how many students take what is recommended (advising students) and how many
 * pick each elective, from past terms. That needs a transcript per student, term by term, the way the university keeps them:
 *   - a student who is in semester S now was in semester S-1 last term, S-2 the term before... (Winter and Spring alternate)
 *   - every term the student takes the core courses of that semester, with grades; a few fail, most pass the makeup
 *   - advising students skip some courses and take them later (so they take LESS of what is recommended, like in real life)
 *   - from semester 9 on students choose electives; some electives are far more popular than others
 *   - this term the courses are "in progress"
 * The names are made up (common Egyptian names, no real people) and generated from a fixed seed, so every run gives the same cohort.
 * GPA and completed hours are worked out from the records, the same way Module 10's seed checks them.
 *
 * Marker for undoing: every demo student has a student ID like 58-7xxxx (the 7 right after the dash).
 */
import { AcademicRecord, Course, User } from '../src/models/index.js';
import { env } from '../src/config/env.js';

/** A student ID of a demo student: two digits, a dash, then 7 and four more digits. */
export const DEMO_ID = /^\d{2}-7\d{4}$/;
/** The accounts the first version of this demo created ("Demo Student 01 ..."). Still removed by --reset. */
export const OLD_DEMO_EMAIL = /^fc\.demo\.\d+@student\.guc\.edu\.eg$/;

// semester now, how many students of each major. Sem 10 are in their last semester: they chose electives last term.
export const COHORTS = [
  { semester: 10, CS: 18, DMET: 6 },
  { semester: 9, CS: 45, DMET: 6 },
  { semester: 5, CS: 38, DMET: 6 },
];
const ADVISING_SHARE = 0.14;

const MALE = ['Ahmed', 'Mohamed', 'Mahmoud', 'Omar', 'Youssef', 'Karim', 'Tarek', 'Hassan', 'Ali', 'Ibrahim', 'Khaled', 'Mostafa', 'Amr', 'Hany', 'Sherif', 'Adham', 'Ziad', 'Seif', 'Hazem', 'Marwan', 'Yehia', 'Fady', 'Bassem', 'Walid', 'Nour', 'Ramy', 'Eyad', 'Moaz', 'Anas', 'Abdelrahman', 'Kareem', 'Taha', 'Hamdy', 'Ayman', 'Wael', 'Samir', 'Magdy', 'Osama', 'Gamal', 'Rashad'];
const FEMALE = ['Nour', 'Salma', 'Mariam', 'Farah', 'Hana', 'Jana', 'Yasmin', 'Reem', 'Dina', 'Nada', 'Habiba', 'Malak', 'Rana', 'Laila', 'Aya', 'Mayar', 'Judy', 'Menna', 'Nadine', 'Rawan', 'Sara', 'Heba', 'Lina', 'Tia', 'Toqa', 'Mai', 'Shahd', 'Hagar', 'Doaa', 'Esraa', 'Basma', 'Rola', 'Ghada', 'Lamis', 'Mennatallah', 'Alaa', 'Nourhan', 'Raghda', 'Sondos', 'Yara'];
const FAMILY = ['Hassan', 'Mahmoud', 'Fahmy', 'Soliman', 'Nasser', 'Ezzat', 'Hegazy', 'Abdelaziz', 'Moustafa', 'Shaker', 'Gaber', 'Lotfy', 'Radwan', 'Salah', 'Zaki', 'Farag', 'Mansour', 'Helmy', 'Sabry', 'Taha', 'Amin', 'Badawy', 'Darwish', 'Eid', 'Fathy', 'Ghoneim', 'Hamed', 'Ismail', 'Kamel', 'Labib', 'Metwally', 'Naguib', 'Okasha', 'Rizk', 'Saad', 'Tawfik', 'Wahba', 'Younis', 'Zayed', 'Abbas', 'Bakr', 'Dawood', 'Elsayed', 'Fouad', 'Gad', 'Habib', 'Khalifa', 'Maher', 'Nabil', 'Shawky'];

// ---------------------------------------------------------------- a small seeded random generator (the same cohort every time)

function makeRandom(seed) {
  let a = seed >>> 0;
  const next = () => {
    a = (a + 0x6d2b79f5) >>> 0;
    let t = a;
    t = Math.imul(t ^ (t >>> 15), t | 1);
    t ^= t + Math.imul(t ^ (t >>> 7), t | 61);
    return ((t ^ (t >>> 14)) >>> 0) / 4294967296;
  };
  const normal = (mean, sd) => mean + sd * Math.sqrt(-2 * Math.log(1 - next())) * Math.cos(2 * Math.PI * next());
  const pick = (list) => list[Math.floor(next() * list.length)];
  const shuffle = (list) => {
    const out = [...list];
    for (let i = out.length - 1; i > 0; i -= 1) {
      const j = Math.floor(next() * (i + 1));
      [out[i], out[j]] = [out[j], out[i]];
    }
    return out;
  };
  return { next, normal, pick, shuffle };
}

// ---------------------------------------------------------------- grades

const PASSING = [['A+', 0.7], ['A', 1.0], ['A-', 1.3], ['B+', 1.7], ['B', 2.0], ['B-', 2.3], ['C+', 2.7], ['C', 3.0], ['C-', 3.3], ['D+', 3.7], ['D', 4.0]];
const POINTS = Object.fromEntries([...PASSING, ['F', 5.0]]);
const letterFor = (points) => PASSING.reduce((best, g) => (Math.abs(g[1] - points) < Math.abs(best[1] - points) ? g : best))[0];

// ---------------------------------------------------------------- terms, counted back from the current one

/** n = 0: Winter 2026/2027 (now), 1: Spring 2025/2026, 2: Winter 2025/2026, 3: Spring 2024/2025 ... (a Summer is not a semester). */
function termBack(n, current) {
  const startYear = Number(current.academicYear.slice(0, 4));
  const year = startYear - Math.ceil(n / 2); // the Winter of that academic year starts in this calendar year
  const winter = n % 2 === 0;
  return { season: winter ? 'Winter' : 'Spring', academicYear: `${year}/${year + 1}` };
}
const ordinal = (t) => Number(t.academicYear.slice(0, 4)) * 3 + (t.season === 'Winter' ? 0 : 1);

// ---------------------------------------------------------------- the generator

/**
 * Builds the demo students and their records (nothing is saved here).
 *   input: { courses (lean docs), advisors (users in the advising system), takenEmails, takenIds, currentTerm }
 *   returns { students: [{ user fields, records }], summary }
 */
export function buildCohorts({ courses, advisors, takenEmails, takenIds, currentTerm }) {
  const rnd = makeRandom(20261210);
  const byCode = new Map(courses.map((c) => [c.code, c]));
  const needs = new Set(courses.flatMap((c) => c.prerequisites ?? [])); // a prerequisite of something: its student must pass it
  const recommended = (major, semester, type) => courses.filter((c) => (type === 'elective' ? c.courseType === 'elective' : c.courseType !== 'elective') && (c.recommendedFor ?? []).some((r) => r.major === major && r.semester === semester));

  // some electives are much more popular than others, so the measured rates visibly differ
  const popularity = new Map(courses.filter((c) => c.courseType === 'elective').map((c) => [c.code, 0.35 + rnd.next() * 1.9]));
  const pickElectives = (major, count) => {
    const pool = recommended(major, 9, 'elective').concat(recommended(major, 10, 'elective')).filter((c, i, all) => all.findIndex((x) => x.code === c.code) === i);
    const chosen = [];
    while (chosen.length < Math.min(count, pool.length)) {
      const left = pool.filter((c) => !chosen.includes(c));
      let ticket = rnd.next() * left.reduce((sum, c) => sum + popularity.get(c.code), 0);
      const hit = left.find((c) => (ticket -= popularity.get(c.code)) <= 0) ?? left[left.length - 1];
      chosen.push(hit);
    }
    return chosen;
  };

  const usedNames = new Set();
  const emails = new Set(takenEmails);
  const ids = new Set(takenIds);
  const makeIdentity = (semester) => {
    for (let tries = 0; tries < 500; tries += 1) {
      const female = rnd.next() < 0.45;
      const first = rnd.pick(female ? FEMALE : MALE);
      const last = rnd.pick(FAMILY);
      const fullName = `${first} ${last}`;
      const email = `${first}.${last}@student.guc.edu.eg`.toLowerCase();
      if (usedNames.has(fullName) || emails.has(email)) continue;
      const studentId = `${58 + (9 - semester)}-${70000 + Math.floor(rnd.next() * 9999)}`;
      if (ids.has(studentId)) continue;
      usedNames.add(fullName);
      emails.add(email);
      ids.add(studentId);
      return { fullName, email, studentId };
    }
    throw new Error('Could not make a unique student name');
  };

  const students = [];
  let advisorTurn = 0;
  let forcedPending = 0;

  for (const cohort of COHORTS) {
    for (const major of ['CS', 'DMET']) {
      for (let i = 0; i < cohort[major]; i += 1) {
        const advising = rnd.next() < ADVISING_SHARE;
        // advising students: weaker, fail more, and skip some courses. One special reason each.
        const reason = advising ? rnd.pick(['unattended_courses', 'unattended_courses', 'more_than_two_failed', 'more_than_two_failed', 'probation']) : null;
        const ability = advising ? (reason === 'probation' ? rnd.normal(3.85, 0.1) : rnd.normal(3.0, 0.35)) : Math.min(3.0, Math.max(0.9, rnd.normal(2.0, 0.55)));
        const failChance = advising ? 0.07 : 0.03;
        const skipChance = advising ? 0.1 : 0;
        const rows = []; // { code, season, academicYear, grade, status }
        const passed = new Set();
        const backlog = [];
        let threeFailedDone = false;
        let unattendedDone = false;

        const attempt = (course, term, { mayFail = true, forceFail = false, unattended = false } = {}) => {
          const code = course.code;
          if ((course.prerequisites ?? []).some((p) => !passed.has(p))) return false;
          if (unattended) {
            rows.push({ code, ...term, grade: 'F', status: 'unattended' });
            rows.push({ code, season: 'First Makeup', academicYear: term.academicYear, grade: 'D', status: 'passed' });
            passed.add(code);
            return true;
          }
          const fails = forceFail || (mayFail && rnd.next() < failChance);
          if (!fails) {
            rows.push({ code, ...term, grade: letterFor(Math.min(4.0, Math.max(0.7, rnd.normal(ability, 0.45)))), status: 'passed' });
            passed.add(code);
            return true;
          }
          rows.push({ code, ...term, grade: 'F', status: 'failed' });
          const leaf = !needs.has(code);
          const unrecovered = leaf && rnd.next() < 0.2;
          if (!unrecovered) {
            rows.push({ code, season: 'First Makeup', academicYear: term.academicYear, grade: 'D', status: 'passed' });
            passed.add(code);
          } else {
            // a course nobody depends on stays failed; it is retaken next year in the same season, if that term has come
            const again = { season: term.season, academicYear: `${Number(term.academicYear.slice(0, 4)) + 1}/${Number(term.academicYear.slice(0, 4)) + 2}` };
            if (ordinal(again) < ordinal(currentTerm)) {
              rows.push({ code, ...again, grade: 'C', status: 'passed' });
              passed.add(code);
            } else if (ordinal(again) === ordinal(currentTerm)) rows.push({ code, ...again, grade: null, status: 'in_progress' });
          }
          return true;
        };

        for (let semester = 1; semester <= cohort.semester; semester += 1) {
          const term = termBack(cohort.semester - semester, currentTerm);
          const isNow = semester === cohort.semester;
          const list = recommended(major, semester);
          const carried = backlog.splice(0); // courses an advising student skipped last semester are taken now
          const regular = [];
          for (const course of list) {
            if (!needs.has(course.code) && rnd.next() < skipChance) backlog.push(course);
            else regular.push(course);
          }
          const all = regular.concat(carried.filter((c) => !regular.includes(c)));
          if (isNow) {
            for (const course of all) {
              if ((course.prerequisites ?? []).some((p) => !passed.has(p))) continue;
              rows.push({ code: course.code, ...term, grade: null, status: 'in_progress' });
            }
            if (semester >= 9) for (const e of pickElectives(major, 2)) if (!rows.some((r) => r.code === e.code)) rows.push({ code: e.code, ...term, grade: null, status: 'in_progress' });
            continue;
          }
          let attempted = 0;
          for (const course of all) {
            const special = advising && !threeFailedDone && reason === 'more_than_two_failed' && semester >= 3 && attempted >= 3 && attempted < 6 && !needs.has(course.code);
            const unatt = advising && !unattendedDone && reason === 'unattended_courses' && semester >= 2 && !needs.has(course.code) && rnd.next() < 0.3;
            if (special) {
              attempt(course, term, { forceFail: true });
              if (attempted === 5) threeFailedDone = true;
            } else if (unatt) {
              attempt(course, term, { unattended: true });
              unattendedDone = true;
            } else if (cohort.semester === 10 && semester === 9 && forcedPending < 3 && !needs.has(course.code) && !advising && rows.every((r) => r.status === 'passed' || r.status === 'in_progress')) {
              // three of the last-year students must still retake one course: certain demand for next term
              rows.push({ code: course.code, ...term, grade: 'F', status: 'failed' });
              forcedPending += 1;
            } else attempt(course, term);
            attempted += 1;
          }
          if (semester >= 9) {
            for (const e of pickElectives(major, 2)) attempt(e, term, { mayFail: false });
          }
        }

        // GPA like Module 10: the passing grade of every passed course, 5.0 once for every course never passed (credit-hour weighted)
        const attemptsByCode = new Map();
        for (const r of rows) if (r.status !== 'in_progress') attemptsByCode.set(r.code, [...(attemptsByCode.get(r.code) ?? []), r]);
        let points = 0;
        let hoursForGpa = 0;
        let completedHours = 0;
        for (const [code, list] of attemptsByCode) {
          const hours = byCode.get(code).creditHours;
          const win = list.find((r) => r.status === 'passed');
          points += (win ? POINTS[win.grade] : 5.0) * hours;
          hoursForGpa += hours;
          if (win) completedHours += hours;
        }
        const gpa = hoursForGpa ? Math.round((points / hoursForGpa) * 100) / 100 : 2.0;
        if (!advising && gpa >= 3.7) continue; // a normal student is never on probation: skip this one (the count is a little lower)
        const failedSeasons = new Map();
        for (const r of rows) if (r.status === 'failed' || r.status === 'unattended') failedSeasons.set(`${r.academicYear}${r.season}`, (failedSeasons.get(`${r.academicYear}${r.season}`) ?? 0) + 1);
        const reasons = [];
        if (advising) {
          if (gpa >= 3.7) reasons.push('probation');
          if ([...failedSeasons.values()].some((n) => n > 2)) reasons.push('more_than_two_failed');
          if (rows.some((r) => r.status === 'unattended')) reasons.push('unattended_courses');
          if (reasons.length === 0) reasons.push('transfer'); // none of the three shows in the records: a transfer student
        }

        const identity = makeIdentity(cohort.semester);
        const advisor = null; // demo students are never assigned to an advisor, so nobody's advisor list or workload changes
        students.push({
          user: {
            fullName: identity.fullName,
            email: identity.email,
            role: 'student',
            password: env.SEED_PASSWORD,
            student: {
              studentId: identity.studentId,
              studentType: advising ? 'advising' : 'normal',
              faculty: 'MET',
              major,
              currentSemester: cohort.semester,
              studyGroup: `${cohort.semester}${major}${1 + (i % 4)}`,
              gpa,
              academicStanding: gpa >= 3.7 ? 'probation' : 'good',
              completedHours,
              advisingReasons: reasons,
              assignedAdvisor: advisor?._id ?? null,
              workflow: advising
                ? { status: 'Not Started', blockingStep: 'Coordinator must assign an advisor', pendingRequestTypes: [], updatedAt: new Date() }
                : { status: null, blockingStep: 'Coordinator must assign a schedule group', pendingRequestTypes: [], updatedAt: new Date() },
            },
          },
          records: rows,
        });
      }
    }
  }
  return students;
}

/** Saves the cohorts (users first, then their records). Returns { students, records }. */
export async function saveCohorts({ currentTerm, dryRun = false }) {
  const [courses, advisors, users] = await Promise.all([
    Course.find().lean(),
    User.find({ role: 'advisor', 'advisor.inAdvisingSystem': true }).select('_id').lean(),
    User.find().select('email student.studentId').lean(),
  ]);
  if (users.some((u) => DEMO_ID.test(u.student?.studentId ?? ''))) throw new Error('Demo students are already there. Run with --reset first.');
  const built = buildCohorts({
    courses,
    advisors,
    takenEmails: users.map((u) => u.email),
    takenIds: users.map((u) => u.student?.studentId).filter(Boolean),
    currentTerm,
  });
  const advising = built.filter((b) => b.user.student.studentType === 'advising').length;
  if (dryRun) return { students: built.length, records: built.reduce((n, b) => n + b.records.length, 0), advising, existing: users.length, dryRun: true };
  const created = await User.create(built.map((b) => b.user)); // create (not insertMany): the password is hashed
  const byCode = new Map(courses.map((c) => [c.code, c]));
  const records = [];
  built.forEach((b, i) => {
    for (const r of b.records) {
      const c = byCode.get(r.code);
      records.push({ student: created[i]._id, course: c._id, courseCode: c.code, creditHours: c.creditHours, academicYear: r.academicYear, season: r.season, grade: r.grade, status: r.status });
    }
  });
  await AcademicRecord.insertMany(records);
  return { students: created.length, records: records.length, advising };
}

/** Removes every demo student (new and old style) and their records. Returns how many students were removed. */
export async function removeCohorts() {
  const demo = await User.find({ $or: [{ 'student.studentId': DEMO_ID }, { email: OLD_DEMO_EMAIL }] }).select('_id').lean();
  if (demo.length === 0) return 0;
  const ids = demo.map((u) => u._id);
  await AcademicRecord.deleteMany({ student: { $in: ids } });
  await User.deleteMany({ _id: { $in: ids } });
  return ids.length;
}
