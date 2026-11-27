import { Course } from '../models/index.js';
import { asyncHandler } from '../utils/asyncHandler.js';
import { ApiError } from '../utils/ApiError.js';
import { findCurrentTerm, deadlineStatus } from '../services/termDeadlines.js';
import { analyseCsv, checkPrerequisites, summariseErrors } from '../services/courseCsv.js';

/**
 * POST /api/catalogue/courses/import   (req 128)
 * Body: { csv: "<the file's text>", dryRun: true | false }
 *
 *   dryRun true  -> only check the file and report what would happen (200, nothing saved)
 *   dryRun false -> check again, and if every row is valid save them all (create new codes,
 *                   update existing ones). If any row has an error NOTHING is saved (400).
 */
export const importCourses = asyncHandler(async (req, res) => {
  const { csv, dryRun } = req.body ?? {};
  if (typeof csv !== 'string' || csv.trim() === '') {
    throw new ApiError(400, 'Send the CSV text in the "csv" field');
  }

  // 1. Read the file and check every row (no database yet)
  const analysis = analyseCsv(csv);
  const errors = [...analysis.errors];
  let toCreate = 0;
  let toUpdate = 0;

  if (!analysis.fatal) {
    // 2. Look up what already exists: prerequisites, and which rows are creates vs updates
    const wantedPrerequisites = [...new Set(analysis.prereqChecks.flatMap((c) => c.prerequisites))];
    const rowCodes = analysis.courses.map((c) => c.data.code);

    const [prerequisiteDocs, existingDocs] = await Promise.all([
      Course.find({ code: { $in: wantedPrerequisites } }).select('code'),
      Course.find({ code: { $in: rowCodes } }).select('code'),
    ]);

    errors.push(
      ...checkPrerequisites({
        prereqChecks: analysis.prereqChecks,
        fileCodes: analysis.fileCodes,
        existingCodes: new Set(prerequisiteDocs.map((d) => d.code)),
      })
    );
    errors.sort((a, b) => a.row - b.row);

    const existing = new Set(existingDocs.map((d) => d.code));
    toUpdate = rowCodes.filter((code) => existing.has(code)).length;
    toCreate = rowCodes.length - toUpdate;
  }

  // a problem with the file itself (wrong columns, no rows) is reported once, not as row errors
  const fileProblem = analysis.fatal
    ? { ...(analysis.missingColumns && { missingColumns: analysis.missingColumns }), ...(analysis.fileError && { fileError: analysis.fileError }) }
    : {};
  const summary = { rows: analysis.rowCount, toCreate, toUpdate, ...summariseErrors(errors), ...fileProblem };

  // 3a. Preview: report only
  if (dryRun === true) {
    return res.json({ valid: !analysis.fatal && errors.length === 0, ...summary });
  }

  // 3b. Real import: all or nothing
  if (analysis.fatal) {
    throw new ApiError(
      400,
      analysis.missingColumns ? `This doesn't look like a course file. Missing columns: ${analysis.missingColumns.join(', ')}.` : analysis.fileError
    );
  }
  if (errors.length > 0) {
    const n = summary.rowsWithErrors;
    return res.status(400).json({
      message: `${n} row${n === 1 ? ' has' : 's have'} errors. Nothing was imported.`,
      ...summary,
    });
  }

  await Course.bulkWrite(
    analysis.courses.map(({ data }) => ({
      updateOne: { filter: { code: data.code }, update: { $set: data }, upsert: true },
    }))
  );

  res.json({ imported: true, created: toCreate, updated: toUpdate, rows: analysis.rowCount });
});
