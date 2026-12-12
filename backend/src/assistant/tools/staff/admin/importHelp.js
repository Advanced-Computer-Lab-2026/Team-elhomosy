import { defineTool, CARD, ACTION_TYPES } from '../../../contracts.js';
import { ApiError } from '../../../../utils/ApiError.js';
import { COURSE_TYPES, FACULTIES, MAJORS, ROLES, SEASONS } from '../../../../constants/enums.js';
import { OPTIONAL_COLUMNS, REQUIRED_COLUMNS } from '../../../../services/courseCsv.js';

/**
 * Hey Slotify staff tool: "Explain these CSV import errors" (brief 10.5). Req 128: "The CSV includes course code, name, credit
 * hours, course type (core, elective, huma), faculty/major, recommended semester, offering season and prerequisites. Before
 * importing, the system validates the required columns and values and shows row-level errors." The page passes the errors it
 * already shows ({ row, column, message }, services/courseCsv.js); the tool groups them and explains each column with the
 * checker's own rules and constants. Pure: no database, nothing stored.
 */

const words = (a) => (a.length <= 2 ? a.join(' or ') : `${a.slice(0, -1).join(', ')} or ${a.at(-1)}`);

/** The fix for each column, from the checker's rules (services/courseCsv.js). */
export const COLUMN_FIX = Object.freeze({
  code: 'Give every course a code (e.g. CSEN 701), each code only once in the file.',
  name: 'Give every course a name.',
  credit_hours: 'A whole number, 0 or more (the course\'s total hours).',
  lecture_hours: 'A number, 0 or more (optional).',
  tutorial_hours: 'A number, 0 or more (optional).',
  lab_hours: 'A number, 0 or more (optional).',
  course_type: `One of ${words(COURSE_TYPES)}.`,
  faculty: `One of ${words(FACULTIES)} (optional).`,
  recommended_for: `major:semester pairs separated by ";", e.g. CS:7;DMET:5 (major ${words(MAJORS)}, semester 1 to 10).`,
  offering_seasons: `Seasons separated by ";", each ${words(SEASONS)}, e.g. Winter;Spring.`,
  prerequisites: 'Course codes separated by ";", e.g. CSEN 102;CSEN 202. Each must be in the catalogue or in the same file, and a course cannot be its own prerequisite.',
});

/** Pure: errors grouped by column (most rows first), each with its fix, the rows and the distinct messages. */
export function groupErrors(errors) {
  const by = new Map();
  for (const e of errors) {
    const col = String(e.column ?? 'file');
    const g = by.get(col) ?? { column: col, rows: new Set(), messages: new Map() };
    if (Number.isInteger(e.row)) g.rows.add(e.row);
    g.messages.set(e.message, (g.messages.get(e.message) ?? 0) + 1);
    by.set(col, g);
  }
  return [...by.values()]
    .map((g) => ({
      column: g.column,
      required: REQUIRED_COLUMNS.includes(g.column),
      count: [...g.messages.values()].reduce((a, b) => a + b, 0),
      rows: [...g.rows].sort((a, b) => a - b),
      messages: [...g.messages.entries()].sort((a, b) => b[1] - a[1]).map(([m, n]) => ({ message: m, count: n })),
      fix: COLUMN_FIX[g.column] ?? 'Check this column against the required format.',
    }))
    .sort((a, b) => b.count - a.count || a.column.localeCompare(b.column));
}

const rowText = (rows) => (rows.length > 8 ? `rows ${rows.slice(0, 8).join(', ')} and ${rows.length - 8} more` : `row${rows.length === 1 ? '' : 's'} ${rows.join(', ')}`);

export default defineTool({
  name: 'admin_import_help',
  description:
    'Explains the course CSV import errors the page shows (req 128): pass them as errors [{ row, column, message }]. Groups them by ' +
    'column with the exact fix and the required / optional columns. Use it for "explain these import errors", "what is wrong with my CSV".',
  roles: [ROLES.ADMIN],
  input: {
    type: 'object',
    properties: {
      errors: {
        type: 'array',
        minItems: 1,
        maxItems: 200,
        items: {
          type: 'object',
          properties: { row: { type: 'integer', minimum: 1 }, column: { type: 'string', maxLength: 40 }, message: { type: 'string', maxLength: 300 } },
          required: ['message'],
          additionalProperties: false,
        },
      },
      missingColumns: { type: 'array', maxItems: 20, items: { type: 'string', maxLength: 40 } },
    },
    required: ['errors'],
    additionalProperties: false,
  },
  async run(input, user) {
    if (user?.role !== ROLES.ADMIN) throw new ApiError(403, 'Import help is for the Administrator'); // the registry checks too
    const groups = groupErrors(input.errors);
    const missing = (input.missingColumns ?? []).filter((c) => REQUIRED_COLUMNS.includes(c));
    return {
      summary: `${input.errors.length} errors in ${new Set(input.errors.map((e) => e.row).filter(Boolean)).size} rows. ${groups
        .slice(0, 5)
        .map((g) => `${g.column} (${rowText(g.rows)}): ${g.fix}`)
        .join(' ')}${missing.length ? ` Missing required columns: ${missing.join(', ')}.` : ''}`,
      data: { groups, requiredColumns: REQUIRED_COLUMNS, optionalColumns: OPTIONAL_COLUMNS, missingColumns: missing, listSeparator: ';' },
      cards: [{ type: CARD.CHECKLIST, title: 'How to fix the CSV', items: groups.map((g) => ({ label: `${g.column}: ${g.count} ${g.count === 1 ? 'error' : 'errors'} (${rowText(g.rows)})`, done: false, detail: g.fix })) }],
      actions: [{ type: ACTION_TYPES.OPEN, label: 'Open the course catalogue', to: '/courses' }],
    };
  },
});
