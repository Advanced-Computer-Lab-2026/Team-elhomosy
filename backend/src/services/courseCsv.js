
import { COURSE_TYPES, FACULTIES, MAJORS, SEASONS } from '../constants/enums.js';

/**
 * Module 6, req 128: reading and checking a courses CSV.
 * Pure functions (no database), so the rules are easy to read and test.
 *
 * Columns (header names are not case-sensitive; spaces count as underscores):
 *   required: code, name, credit_hours, course_type, recommended_for, offering_seasons
 *   optional: lecture_hours, tutorial_hours, lab_hours, faculty, prerequisites
 * Lists inside one cell use ";" because "," separates the columns:
 *   recommended_for   CS:7;DMET:5     (major:semester)
 *   offering_seasons  Winter;Spring
 *   prerequisites     CSEN 102;CSEN 202
 * Row numbers in errors are spreadsheet rows: the header is row 1, the first course is row 2.
 */

export const REQUIRED_COLUMNS = ['code', 'name', 'credit_hours', 'course_type', 'recommended_for', 'offering_seasons'];
export const OPTIONAL_COLUMNS = ['lecture_hours', 'tutorial_hours', 'lab_hours', 'faculty', 'prerequisites'];

const MAX_ERRORS_RETURNED = 100;

const normalizeHeader = (h) => String(h ?? '').trim().toLowerCase().replace(/\s+/g, '_');
const normalizeCode = (c) => String(c ?? '').trim().replace(/\s+/g, ' ').toUpperCase();
const splitList = (v) =>
  String(v ?? '')
    .split(';')
    .map((s) => s.trim())
    .filter(Boolean);

/** ['core','elective','huma'] -> "core, elective or huma" */
const listWords = (values) => (values.length < 2 ? values.join('') : `${values.slice(0, -1).join(', ')} or ${values.at(-1)}`);

/**
 * Minimal CSV reader: handles quoted cells, commas and line breaks inside quotes,
 * "" for a quote inside quotes, and Windows or Unix line endings.
 * Returns an array of rows, each an array of cell strings.
 */
export function parseCsv(text) {
  const rows = [];
  let row = [];
  let cell = '';
  let inQuotes = false;

  for (let i = 0; i < text.length; i += 1) {
    const ch = text[i];
    if (inQuotes) {
      if (ch === '"') {
        if (text[i + 1] === '"') {
          cell += '"';
          i += 1;
        } else inQuotes = false;
      } else cell += ch;
    } else if (ch === '"') inQuotes = true;
    else if (ch === ',') {
      row.push(cell);
      cell = '';
    } else if (ch === '\n' || ch === '\r') {
      if (ch === '\r' && text[i + 1] === '\n') i += 1;
      row.push(cell);
      rows.push(row);
      row = [];
      cell = '';
    } else cell += ch;
  }
  if (cell !== '' || row.length) {
    row.push(cell);
    rows.push(row);
  }
  return rows;
}

/**
 * Check every row and collect ALL the problems (not just the first).
 * Returns { rowCount, courses: [{ rowNo, data }], errors: [{ row, column, message }],
 *           prereqChecks, fileCodes, fatal }.
 * Prerequisites are checked afterwards by checkPrerequisites (they need the database).
 */
export function analyseCsv(text) {
  const records = parseCsv(String(text).replace(/^\uFEFF/, ''));
  const header = (records[0] || []).map(normalizeHeader);

  // the real number of data rows (the header is not one, blank lines are not): also counted when the header is wrong
  const dataRowCount = records.slice(1).filter((cells) => cells.some((c) => String(c).trim() !== '')).length;

  // A wrong header is ONE problem with the file (missingColumns), not an error on a row.
  const missing = REQUIRED_COLUMNS.filter((c) => !header.includes(c));
  if (missing.length) {
    return {
      rowCount: dataRowCount,
      courses: [],
      errors: [],
      missingColumns: missing,
      prereqChecks: [],
      fileCodes: new Set(),
      fatal: true,
    };
  }

  const index = {};
  header.forEach((name, i) => {
    if (index[name] === undefined) index[name] = i;
  });

  const rows = records
    .slice(1)
    .map((cells, i) => ({ rowNo: i + 2, cells }))
    .filter((r) => r.cells.some((c) => String(c).trim() !== ''));

  if (rows.length === 0) {
    return {
      rowCount: 0,
      courses: [],
      errors: [],
      fileError: 'The file has a header but no course rows.',
      prereqChecks: [],
      fileCodes: new Set(),
      fatal: true,
    };
  }

  const errors = [];
  const courses = [];
  const prereqChecks = [];
  const seen = new Map(); // code -> first row it appeared on

  for (const { rowNo, cells } of rows) {
    const get = (name) => (index[name] === undefined ? '' : String(cells[index[name]] ?? '').trim());
    const add = (column, message) => errors.push({ row: rowNo, column, message });
    const errorsBefore = errors.length;

    // code
    const code = normalizeCode(get('code'));
    if (!code) add('code', 'Missing value');
    else if (seen.has(code)) add('code', `${code} already appears on row ${seen.get(code)}`);
    else seen.set(code, rowNo);

    // name
    const name = get('name');
    if (!name) add('name', 'Missing value');

    // hours
    const hours = (column, required) => {
      const raw = get(column);
      if (raw === '') {
        if (required) add(column, 'Missing value');
        return required ? undefined : 0;
      }
      const n = Number(raw);
      if (!Number.isFinite(n) || n < 0) {
        add(column, `"${raw}" must be a number, 0 or more`);
        return undefined;
      }
      return n;
    };
    const lectureHours = hours('lecture_hours', false);
    const tutorialHours = hours('tutorial_hours', false);
    const labHours = hours('lab_hours', false);
    const creditHours = hours('credit_hours', true);

    // course type
    const typeRaw = get('course_type');
    let courseType;
    if (!typeRaw) add('course_type', 'Missing value');
    else {
      courseType = COURSE_TYPES.find((t) => t === typeRaw.toLowerCase());
      if (!courseType) add('course_type', `"${typeRaw}" must be ${listWords(COURSE_TYPES)}`);
    }

    // faculty (optional, defaults to the first faculty)
    let faculty = FACULTIES[0];
    const facultyRaw = get('faculty');
    if (facultyRaw) {
      faculty = FACULTIES.find((f) => f.toLowerCase() === facultyRaw.toLowerCase());
      if (!faculty) add('faculty', `"${facultyRaw}" must be ${listWords(FACULTIES)}`);
    }

    // recommended major + semester, e.g. CS:7;DMET:5
    const recommendedFor = [];
    const recRaw = get('recommended_for');
    if (!recRaw) add('recommended_for', 'Missing value');
    else {
      for (const part of splitList(recRaw)) {
        const [majorText = '', semesterText = ''] = part.split(':').map((s) => s.trim());
        const major = MAJORS.find((m) => m.toLowerCase() === majorText.toLowerCase());
        const semester = Number(semesterText);
        if (!major || !Number.isInteger(semester) || semester < 1 || semester > 10) {
          add('recommended_for', `"${part}" must look like CS:7 (major ${listWords(MAJORS)}, semester 1 to 10)`);
        } else if (!recommendedFor.some((r) => r.major === major && r.semester === semester)) {
          recommendedFor.push({ major, semester });
        }
      }
    }

    // offering seasons, e.g. Winter;Spring
    const offeringSeasons = [];
    const seasonRaw = get('offering_seasons');
    if (!seasonRaw) add('offering_seasons', 'Missing value');
    else {
      for (const part of splitList(seasonRaw)) {
        const season = SEASONS.find((s) => s.toLowerCase() === part.toLowerCase());
        if (!season) add('offering_seasons', `"${part}" must be ${listWords(SEASONS)}`);
        else if (!offeringSeasons.includes(season)) offeringSeasons.push(season);
      }
    }

    // prerequisites: format is checked here, "does it exist?" in checkPrerequisites
    const prerequisites = [...new Set(splitList(get('prerequisites')).map(normalizeCode))];
    if (code && prerequisites.includes(code)) add('prerequisites', 'A course cannot be its own prerequisite');
    prereqChecks.push({ rowNo, code, prerequisites });

    if (errors.length === errorsBefore) {
      courses.push({
        rowNo,
        data: {
          code,
          name,
          lectureHours,
          tutorialHours,
          labHours,
          creditHours,
          courseType,
          faculty,
          recommendedFor,
          offeringSeasons,
          prerequisites,
        },
      });
    }
  }

  return { rowCount: rows.length, courses, errors, prereqChecks, fileCodes: new Set(seen.keys()), fatal: false };
}

/**
 * Every prerequisite must be a course already in the catalogue OR a course defined in the same file.
 * existingCodes: Set of codes found in the database.
 */
export function checkPrerequisites({ prereqChecks, fileCodes, existingCodes }) {
  const errors = [];
  for (const { rowNo, code, prerequisites } of prereqChecks) {
    for (const pre of prerequisites) {
      if (pre === code) continue; // already reported as "its own prerequisite"
      if (!existingCodes.has(pre) && !fileCodes.has(pre)) {
        errors.push({ row: rowNo, column: 'prerequisites', message: `${pre} is not in the catalogue` });
      }
    }
  }
  return errors;
}

/** Counts for the modal, with the list capped so a very broken file doesn't flood the response. */
export function summariseErrors(errors) {
  return {
    errorCount: errors.length,
    rowsWithErrors: new Set(errors.map((e) => e.row)).size,
    errors: errors.slice(0, MAX_ERRORS_RETURNED),
  };
}
