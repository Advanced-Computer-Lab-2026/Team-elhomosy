import { useEffect, useState } from 'react';
import { useSearchParams } from 'react-router-dom';
import {
  Alert,
  Badge,
  Button,
  DataTable,
  EmptyState,
  FilterBar,
  Modal,
  PageHeader,
  Pagination,
  RowActions,
  SearchBar,
  Spinner,
  Tag,
  useToast,
} from '../../../components/ui';
import { errorMessage } from '../../../api/client.js';
import ImportCoursesModal from '../components/ImportCoursesModal.jsx';
import { deleteCourse, fetchCourse, fetchCourses } from '../coursesApi.js';
import CourseFormDrawer from '../components/CourseFormDrawer.jsx';
import CourseDetailsDrawer from '../components/CourseDetailsDrawer.jsx';
import {
  COURSE_TYPE_OPTIONS,
  MAJOR_OPTIONS,
  PAGE_SIZE,
  SEASON_OPTIONS,
  SEMESTER_OPTIONS,
  majorLabel,
  semesterLabel,
  typeLabel,
  typeTone,
} from '../courseUtils.js';

// One chip per filter, in the order of the requirement. The ids are the query names the backend reads.
const FILTERS = [
  { id: 'major', label: 'Major', options: MAJOR_OPTIONS, multiple: true },
  { id: 'type', label: 'Type', options: COURSE_TYPE_OPTIONS, multiple: true },
  { id: 'semester', label: 'Semester', options: SEMESTER_OPTIONS, multiple: true },
  { id: 'season', label: 'Season', options: SEASON_OPTIONS, multiple: true },
];

const FILTER_IDS = FILTERS.map((f) => f.id);

/**
 * Course Catalogue: view the list and each course (req 19), create (req 18),
 * update (req 20) and delete (req 21).
 * Search, filters and page live in the URL (?search=&major=CS,DMET&page=2), as the team guide asks.
 */
// Table cells don't wrap by default; long values here wrap onto more lines instead of widening the table,
// so the whole catalogue fits a 1366px laptop without scrolling sideways.
const Wrap = ({ width, children }) => <span style={{ display: 'block', whiteSpace: 'normal', minWidth: width, maxWidth: width + 50 }}>{children}</span>;

export default function CoursesPage() {
  const toast = useToast();
  const [params, setParams] = useSearchParams();

  const search = params.get('search') || '';
  const page = Number(params.get('page')) || 1;
  const values = Object.fromEntries(FILTER_IDS.map((id) => [id, (params.get(id) || '').split(',').filter(Boolean)]));
  const queryKey = params.toString();

  const [items, setItems] = useState([]);
  const [total, setTotal] = useState(0);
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

  const clearAll = () => update({ search: '', ...Object.fromEntries(FILTER_IDS.map((id) => [id, ''])) });

  // Load the list whenever the URL (search, filters, page) changes or after a save/delete.
  useEffect(() => {
    let ignore = false;
    const query = Object.fromEntries(new URLSearchParams(queryKey).entries());
    query.limit = PAGE_SIZE;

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
  }, [queryKey, reloadTick]);

  const reload = () => setReloadTick((n) => n + 1);

  // ---- details (req 19)
  const openDetails = (row) => {
    setDetails({ open: true, course: row });
    // show the row straight away, then refresh it from the details endpoint
    fetchCourse(row._id)
      .then((fresh) => setDetails((d) => (d.open ? { open: true, course: fresh } : d)))
      .catch(() => {});
  };
  const closeDetails = () => setDetails({ open: false, course: null });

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

  // ---- delete (req 21)
  const askDelete = (course) => {
    setDeleteError('');
    setToDelete(course);
  };

  const confirmDelete = async () => {
    try {
      setDeleting(true);
      setDeleteError('');
      await deleteCourse(toDelete._id);
      toast(`${toDelete.code} deleted`);
      setToDelete(null);
      // If that was the last row on this page, go back one page
      if (items.length === 1 && page > 1) update({ page: page - 1 });
      else reload();
    } catch (err) {
      // e.g. 409: the course is used by offerings, records or other courses
      setDeleteError(errorMessage(err));
    } finally {
      setDeleting(false);
    }
  };

  // ---- table
  const columns = [
    { key: 'code', header: 'Code', render: (c) => <span className="ot-mono">{c.code}</span> },
    { key: 'name', header: 'Name', render: (c) => <Wrap width={170}>{c.name}</Wrap> },
    { key: 'creditHours', header: 'CH', render: (c) => c.creditHours },
    {
      key: 'courseType',
      header: 'Type',
      render: (c) => (
        <Badge tone={typeTone(c.courseType)} dot={false}>
          {typeLabel(c.courseType)}
        </Badge>
      ),
    },
    { key: 'major', header: 'Major', render: (c) => majorLabel(c) },
    { key: 'sem', header: 'Sem', render: (c) => <Wrap width={60}>{semesterLabel(c)}</Wrap> },
    { key: 'season', header: 'Season', render: (c) => <Wrap width={90}>{c.offeringSeasons?.join(', ') || '–'}</Wrap> },
    {
      key: 'prerequisites',
      header: 'Prerequisites',
      render: (c) =>
        c.prerequisites?.length ? (
          <span style={{ display: 'flex', gap: 6, flexWrap: 'wrap', minWidth: 90, maxWidth: 190 }}>
            {c.prerequisites.map((code) => (
              <Tag key={code}>{code}</Tag>
            ))}
          </span>
        ) : (
          <span style={{ opacity: 0.6 }}>None</span>
        ),
    },
    {
      key: 'actions',
      header: '',
      width: 96,
      align: 'right',
      render: (c) => <RowActions onEdit={() => openEdit(c)} onDelete={() => askDelete(c)} />,
    },
  ];

  const anyFilter = FILTER_IDS.some((id) => values[id].length > 0) || search !== '';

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

      <div style={{ display: 'flex', flexDirection: 'column', gap: 'var(--space-4)' }}>
        {/* search and the Filters button on one row */}
        <div className="ot-searchrow">
          <SearchBar
            placeholder="Search by course code or name"
            value={search}
            onSearch={(text) => update({ search: text })}
          />
          <FilterBar
            filters={FILTERS}
            values={values}
            onChange={(next) => update(Object.fromEntries(FILTER_IDS.map((id) => [id, next[id] || []])))}
            resultLabel={`${total} course${total === 1 ? '' : 's'}`}
          />
        </div>

        {loadError && (
          <Alert tone="danger" title="Could not load the catalogue">
            {loadError}
          </Alert>
        )}

        {loading && items.length === 0 ? (
          <Spinner />
        ) : (
          <>
            <DataTable
              columns={columns}
              rows={items}
              rowKey="_id"
              onRowClick={openDetails}
              empty={
                <EmptyState
                  icon="book"
                  title="No courses match"
                  description={anyFilter ? 'Try a different search or clear the filters.' : 'The catalogue is empty. Add the first course.'}
                  action={
                    anyFilter ? (
                      <Button onClick={clearAll}>Clear filters</Button>
                    ) : (
                      <Button variant="primary" icon="plus" onClick={openCreate}>
                        New course
                      </Button>
                    )
                  }
                />
              }
            />
            <Pagination page={page} total={total} pageSize={PAGE_SIZE} onChange={(p) => update({ page: p })} />
          </>
        )}

        <div style={{ fontSize: 13, opacity: 0.75 }}>
          Click a row to see the full course details. The pencil opens the edit form; the bin deletes after confirmation.
        </div>
      </div>

      <CourseDetailsDrawer open={details.open} course={details.course} onClose={closeDetails} onEdit={openEdit} />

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

      <Modal
        open={Boolean(toDelete)}
        onClose={() => !deleting && setToDelete(null)}
        icon="trash"
        title="Delete course"
        req="21"
        description={toDelete ? `Delete ${toDelete.code} · ${toDelete.name}? This cannot be undone.` : undefined}
        footer={
          <>
            <Button variant="ghost" onClick={() => setToDelete(null)} disabled={deleting}>
              Cancel
            </Button>
            <Button variant="danger" icon="trash" onClick={confirmDelete} loading={deleting}>
              Delete course
            </Button>
          </>
        }
      >
        {deleteError && <Alert tone="danger">{deleteError}</Alert>}
      </Modal>
    </>
  );
}