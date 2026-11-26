import { useEffect, useState } from 'react';
import { useSearchParams } from 'react-router-dom';
import {
  ActiveChips,
  Alert,
  Button,
  ConfirmDialog,
  DataTable,
  EmptyState,
  FilterButton,
  PageHeader,
  Pagination,
  SearchBar,
  useFitRows,
  useToast,
} from '../../../components/ui';
import { errorMessage } from '../../../api/client.js';
import ImportCoursesModal from '../components/ImportCoursesModal.jsx';
import { deleteCourse, fetchCourse, fetchCourses } from '../coursesApi.js';
import CourseFormDrawer from '../components/CourseFormDrawer.jsx';
import CourseDetailsModal from '../components/CourseDetailsModal.jsx';
import InlineChipFilter from '../../m04-students/components/InlineChipFilter.jsx';
import '../../m04-students/students.css'; // InlineChipFilter's toolbar button style (.m04-tool)
import '../catalogue.css';
import { COURSE_TYPE_OPTIONS, MAJOR_OPTIONS, ROW_HEIGHT, SEASON_OPTIONS, SEMESTER_OPTIONS } from '../courseUtils.js';

// The ids are the query names the backend reads. Semester and Major sit in the toolbar; the rest in "Filters".
// (Credit hours is not a filter: GET /catalogue/courses can't filter by it.)
const QUICK = [
  { id: 'semester', label: 'Semester', options: SEMESTER_OPTIONS, multiple: true },
  { id: 'major', label: 'Major', options: MAJOR_OPTIONS, multiple: true },
];
const MORE = [
  { id: 'type', label: 'Type', options: COURSE_TYPE_OPTIONS, multiple: true },
  { id: 'season', label: 'Season', options: SEASON_OPTIONS, multiple: true },
];
const FILTERS = [...QUICK, ...MORE];
const FILTER_IDS = FILTERS.map((f) => f.id);

/** "CS" or "CS · DMET": the distinct majors the course is recommended for. */
const majorsText = (c) => {
  const majors = [...new Set((c.recommendedFor ?? []).map((r) => r.major))];
  return (majors.length ? majors : c.majors ?? []).join(' · ') || '–';
};
/** "10" or "9, 10": the distinct recommended semesters. */
const semestersText = (c) => [...new Set((c.recommendedFor ?? []).map((r) => r.semester))].sort((a, b) => a - b).join(', ') || '–';

/** Every course of the catalogue as Map(code -> course), for prerequisite names in the pop-up (100 per page). */
async function loadCourseIndex() {
  const map = new Map();
  for (let page = 1; page <= 20; page += 1) {
    const data = await fetchCourses({ page, limit: 100 });
    data.items.forEach((c) => map.set(c.code, c));
    if (data.items.length === 0 || map.size >= data.total) break;
  }
  return map;
}

/**
 * Course Catalogue: view the list and each course (req 19), create (req 18),
 * update (req 20) and delete (req 21).
 * Search, filters and page live in the URL (?search=&major=CS,DMET&page=2), as the team guide asks.
 * A row opens the course pop-up (CourseDetailsModal): edit and delete live there, not on the rows.
 */
export default function CoursesPage() {
  const toast = useToast();
  const [params, setParams] = useSearchParams();

  const search = params.get('search') || '';
  const page = Number(params.get('page')) || 1;
  const values = Object.fromEntries(FILTER_IDS.map((id) => [id, (params.get(id) || '').split(',').filter(Boolean)]));
  const queryKey = params.toString();

  const [items, setItems] = useState([]);
  const [total, setTotal] = useState(0);
  const [catalogueTotal, setCatalogueTotal] = useState(null); // "Showing X of Y courses"
  const [courseIndex, setCourseIndex] = useState(null); // Map(code -> course), loaded when the pop-up first opens
  const [loading, setLoading] = useState(true);
  const [loadError, setLoadError] = useState('');
  const [reloadTick, setReloadTick] = useState(0);

  const [form, setForm] = useState({ open: false, course: null });
  const [details, setDetails] = useState({ open: false, course: null });
  const [importOpen, setImportOpen] = useState(false);
  const [toDelete, setToDelete] = useState(null);
  const [deleting, setDeleting] = useState(false);
  const [deleteError, setDeleteError] = useState('');

  /** Change some URL values at once. Any change except the page itself goes back to page 1. */
  const update = (changes) => {
    setParams(
      (prev) => {
        const next = new URLSearchParams(prev);
        Object.entries(changes).forEach(([key, value]) => {
          const text = Array.isArray(value) ? value.join(',') : value == null ? '' : String(value);
          if (text === '') next.delete(key);
          else next.set(key, text);
        });
        if (!('page' in changes)) next.delete('page');
        return next;
      },
      { replace: true }
    );
  };

  // rows per page = the whole rows that fit in the space left on the screen (the server is asked for that many)
  const fit = useFitRows({ rowHeight: ROW_HEIGHT, watch: loading, page, onPage: (p) => update({ page: p }) });

  const clearFilters = () => update(Object.fromEntries(FILTER_IDS.map((id) => [id, ''])));
  const clearAll = () => update({ search: '', ...Object.fromEntries(FILTER_IDS.map((id) => [id, ''])) });
  const setFilterValues = (next) => update(Object.fromEntries(FILTER_IDS.map((id) => [id, next[id] ?? []])));

  // Load the list whenever the URL (search, filters, page) changes or after a save/delete.
  useEffect(() => {
    if (!fit.ready) return undefined; // wait for the first measure: the page size is not known yet
    let ignore = false;
    const query = Object.fromEntries(new URLSearchParams(queryKey).entries());
    query.limit = fit.size;

    setLoading(true);
    fetchCourses(query)
      .then((data) => {
        if (ignore) return;
        setItems(data.items);
        setTotal(data.total);
        setLoadError('');
      })
      .catch((err) => !ignore && setLoadError(errorMessage(err)))
      .finally(() => !ignore && setLoading(false));

    return () => {
      ignore = true;
    };
  }, [queryKey, reloadTick, fit.ready, fit.size]);

  // The whole catalogue's size (Y in "Showing X of Y"), refreshed after a save, import or delete.
  useEffect(() => {
    let ignore = false;
    fetchCourses({ limit: 1 })
      .then((data) => !ignore && setCatalogueTotal(data.total))
      .catch(() => {});
    return () => {
      ignore = true;
    };
  }, [reloadTick]);

  const reload = () => {
    setReloadTick((n) => n + 1);
    setCourseIndex(null); // prerequisite names may have changed
  };

  // ---- details (req 19)
  const showCourse = (row) => {
    setDeleteError('');
    setDetails({ open: true, course: row });
    // show the row straight away, then refresh it from the details endpoint
    fetchCourse(row._id)
      .then((fresh) => setDetails((d) => (d.open && d.course?._id === fresh._id ? { open: true, course: fresh } : d)))
      .catch(() => {});
  };
  const closeDetails = () => {
    setDetails({ open: false, course: null });
    setDeleteError('');
  };
  useEffect(() => {
    if (!details.open || courseIndex) return;
    loadCourseIndex()
      .then(setCourseIndex)
      .catch(() => setCourseIndex(new Map())); // prerequisites then show their codes only
  }, [details.open, courseIndex]);

  // ---- create / edit (reqs 18, 20)
  const openCreate = () => setForm({ open: true, course: null });
  const openEdit = (course) => {
    closeDetails();
    setForm({ open: true, course });
  };
  const closeForm = () => setForm((f) => ({ ...f, open: false }));

  const handleSaved = (course, wasEdit) => {
    toast(wasEdit ? `${course.code} updated` : `${course.code} created`);
    closeForm();
    reload();
  };

  // ---- delete (req 21): from the pop-up, after the ConfirmDialog
  const askDelete = (course) => {
    setDeleteError('');
    setToDelete(course);
  };

  const confirmDelete = async () => {
    const course = toDelete;
    try {
      setDeleting(true);
      setDeleteError('');
      await deleteCourse(course._id);
      toast(`${course.code} deleted`);
      setToDelete(null);
      closeDetails();
      // If that was the last row on this page, go back one page
      if (items.length === 1 && page > 1) update({ page: page - 1 });
      else reload();
    } catch (err) {
      // e.g. 409: the course is used by offerings, records or other courses. Shown inside the pop-up.
      setToDelete(null);
      setDeleteError(errorMessage(err));
    } finally {
      setDeleting(false);
    }
  };

  // ---- table: the whole row opens the pop-up (DataTable makes it focusable, Enter opens, and adds the chevron)
  const columns = [
    { key: 'code', header: 'Code', width: '160px', render: (c) => <span className="ot-mono m06-code">{c.code}</span> },
    { key: 'name', header: 'Name', width: '45%', render: (c) => <span className="m06-cell-name" title={c.name}>{c.name}</span> },
    { key: 'major', header: 'Major', width: '20%', render: majorsText },
    { key: 'semester', header: 'Semester', render: semestersText },
  ];

  const anyFilter = FILTER_IDS.some((id) => values[id].length > 0);
  const catalogueEmpty = !anyFilter && search === '' && total === 0;
  // the footer already says "Showing 1–20 of 76"; only a narrowed list adds the one thing it does not: the catalogue's size
  const narrowed = catalogueTotal != null && total !== catalogueTotal ? `Filtered from ${catalogueTotal} courses` : '';

  return (
    <>
      <PageHeader
  title="Course Catalogue"
  actions={
    <>
      <Button variant="secondary" icon="upload" onClick={() => setImportOpen(true)}>
        Import CSV
      </Button>
      <Button variant="primary" icon="plus" onClick={openCreate}>
        New course
      </Button>
    </>
  }
/>

      <div className="m06-courses">
        <div className="m06-toolbar">
          <SearchBar placeholder="Search by Code or Name" label="Search courses by code or name" value={search} onSearch={(text) => update({ search: text })} />
          {QUICK.map((def) => (
            <InlineChipFilter key={def.id} def={def} selected={values[def.id]} onChange={(v) => update({ [def.id]: v })} listAll className="m06-tool" />
          ))}
          <FilterButton defs={MORE} values={values} onChange={(next) => setFilterValues({ ...Object.fromEntries(QUICK.map((d) => [d.id, values[d.id]])), ...next })} />
        </div>

        <div className="m06-chiprow">
          <div className="m06-chiprow__chips">
            <ActiveChips defs={FILTERS} values={values} onChange={setFilterValues} />
            {anyFilter && (
              <button type="button" className="m06-clear" onClick={clearFilters}>
                Clear all
              </button>
            )}
          </div>
          {narrowed && !loading && <span className="m06-showing">{narrowed}</span>}
        </div>

        {loadError && (
          <Alert tone="danger" title="Could not load the catalogue">
            {loadError}{' '}
            <Button size="sm" variant="secondary" onClick={reload}>
              Try again
            </Button>
          </Alert>
        )}

        <div className="m06-table ot-fit" ref={fit.ref}>
          <DataTable
              loading={loading && items.length === 0}
              caption="Courses"
              columns={columns}
              rows={items}
              rowKey="_id"
              onRowClick={showCourse}
              empty={
                catalogueEmpty ? (
                  <EmptyState
                    icon="book"
                    title="No courses yet"
                    description="The catalogue is empty. Add the first course or import a CSV."
                    action={
                      <Button variant="primary" icon="plus" onClick={openCreate}>
                        New course
                      </Button>
                    }
                  />
                ) : (
                  <EmptyState
                    icon="search"
                    title="No courses match"
                    description="Try a different search or clear the filters."
                    action={<Button onClick={clearAll}>Clear filters</Button>}
                  />
                )
              }
            />
        </div>
        <div className="ot-fit-foot">
          <Pagination inline page={page} total={total} pageSize={fit.size} onChange={(p) => update({ page: p })} label="Course catalogue pages" />
        </div>
      </div>

      <CourseDetailsModal
        open={details.open}
        course={details.course}
        courseByCode={courseIndex}
        onOpenCourse={showCourse}
        onClose={closeDetails}
        onEdit={openEdit}
        onDelete={askDelete}
        deleteError={deleteError}
        locked={Boolean(toDelete)}
      />

      <CourseFormDrawer open={form.open} course={form.course} onClose={closeForm} onSaved={handleSaved} />

      <ImportCoursesModal
  open={importOpen}
  onClose={() => setImportOpen(false)}
  onImported={(r) => {
    toast(`Imported ${r.rows} courses (${r.created} new, ${r.updated} updated)`);
    setImportOpen(false);
    reload();
  }}
/>

      <ConfirmDialog
        open={Boolean(toDelete)}
        onClose={() => !deleting && setToDelete(null)}
        onConfirm={confirmDelete}
        title="Delete course"
        confirmLabel="Delete course"
        loading={deleting}
      >
        {toDelete ? `Delete ${toDelete.code} · ${toDelete.name}? This cannot be undone.` : null}
      </ConfirmDialog>
    </>
  );
}