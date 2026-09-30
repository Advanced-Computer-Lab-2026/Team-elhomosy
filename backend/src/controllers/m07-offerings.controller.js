import { CourseOffering, Course, Term } from '../models/index.js';
import { ApiError } from '../utils/ApiError.js';
import { asyncHandler } from '../utils/asyncHandler.js';
import { escapeRegex, paging } from '../utils/query.js';

/**
 * MODULE 7: Course Offerings.
 * Slice 1 (req 23): list the offerings of a term, and open one offering with all its groups.
 * Only the Module 7 owner edits this file.
 */

// ---------------------------------------------------------------- small helpers

/** { lecture: 1, tutorial: 5, lab: 3 }  (the wireframe shows this as "1 L · 5 T · 3 Lab") */
function countGroups(groups = []) {
  const counts = { lecture: 0, tutorial: 0, lab: 0 };
  for (const g of groups) counts[g.type] += 1;
  return counts;
}

/** Seats over all groups: { assigned: 325, total: 415 } (the wireframe shows "325 / 415 seats") */
function seatTotals(groups = []) {
  return groups.reduce(
    (sum, g) => ({ assigned: sum.assigned + (g.assignedCount ?? 0), total: sum.total + (g.maxCapacity ?? 0) }),
    { assigned: 0, total: 0 }
  );
}

const TYPE_ORDER = { lecture: 0, tutorial: 1, lab: 2 };

// ---------------------------------------------------------------- GET /api/offerings   (req 23)

/**
 * The list on the left of the page.
 *   GET /api/offerings?term=<termId>&status=published|draft&search=csen&page=1&limit=20
 *   - term    optional. Without it we use the CURRENT term (the one with isCurrent: true).
 *   - status  optional. "published" or "draft". Without it you get both (the "All" tab).
 *   - search  optional. Matches the course code or the course name.
 * Returns { items, total, page, limit, term }, the shape every list in this project uses.
 */
export const listOfferings = asyncHandler(async (req, res) => {
  const { page, limit, skip } = paging(req.query);

  // 1) Which term?
  const term = req.query.term ? await Term.findById(req.query.term) : await Term.findOne({ isCurrent: true });
  if (!term) throw new ApiError(404, req.query.term ? 'Term not found' : 'No current term is set');

  const filter = { term: term._id };

  // 2) The All / Published / Drafts tabs
  if (req.query.status === 'published') filter.isPublished = true;
  if (req.query.status === 'draft') filter.isPublished = false;

  // 3) Search. An offering doesn't store its course's code or name (those live on the Course),
  //    so we first find the matching courses, then keep only the offerings of those courses.
  const search = String(req.query.search ?? '').trim();
  if (search) {
    const rx = new RegExp(escapeRegex(search), 'i');
    const courses = await Course.find({ $or: [{ code: rx }, { name: rx }] }).select('_id');
    filter.course = { $in: courses.map((c) => c._id) };
  }

  // 4) Load, sort by course code, and cut out the requested page.
  //    One term has only a few dozen offerings, so sorting and paging here in JavaScript is simple and fast enough.
  const offerings = (await CourseOffering.find(filter).populate('course', 'code name').lean()).filter((o) => o.course); // skip offerings whose course was deleted
  offerings.sort((a, b) => a.course.code.localeCompare(b.course.code, undefined, { numeric: true }));

  const items = offerings.slice(skip, skip + limit).map((o) => ({
    _id: o._id,
    course: { _id: o.course._id, code: o.course.code, name: o.course.name },
    isPublished: o.isPublished,
    groupCounts: countGroups(o.groups),
  }));

  res.json({
    items,
    total: offerings.length,
    page,
    limit,
    term: { _id: term._id, name: term.name, season: term.season, academicYear: term.academicYear },
  });
});

// ---------------------------------------------------------------- GET /api/offerings/:id   (req 23)

/**
 * The detail on the right of the page: the offering and ALL its groups with their sessions.
 * Each group includes `remainingCapacity`, which the model calculates (it is never stored).
 */
export const getOffering = asyncHandler(async (req, res) => {
  const offering = await CourseOffering.findById(req.params.id).populate('course', 'code name creditHours courseType').populate('term');
  if (!offering) throw new ApiError(404, 'Offering not found');

  const data = offering.toJSON();
  data.groups.sort((a, b) => TYPE_ORDER[a.type] - TYPE_ORDER[b.type] || a.groupNumber - b.groupNumber);
  data.groupCounts = countGroups(data.groups);
  data.seats = seatTotals(data.groups);

  res.json({ offering: data });
});