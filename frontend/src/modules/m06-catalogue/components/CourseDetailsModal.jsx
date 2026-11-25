import { Alert, Button, Icon, Modal } from '../../../components/ui';
import { SEASON_OPTIONS, typeLabel } from '../courseUtils.js';

const SESSIONS = [
  { key: 'lectureHours', label: 'Lecture' },
  { key: 'tutorialHours', label: 'Tutorial' },
  { key: 'labHours', label: 'Lab' },
];

const seasonValue = (s) => (typeof s === 'string' ? s : s.value);

/** "semesters 9 and 10" / "semester 1" / "semesters 3, 5 and 7" */
function semestersText(list) {
  const sorted = [...new Set(list)].sort((a, b) => a - b);
  if (sorted.length === 1) return `semester ${sorted[0]}`;
  return `semesters ${sorted.slice(0, -1).join(', ')} and ${sorted[sorted.length - 1]}`;
}

/** recommendedFor -> [{ major, text }], one line per major */
function takenBy(recommendedFor = []) {
  const byMajor = new Map();
  recommendedFor.forEach((r) => byMajor.set(r.major, [...(byMajor.get(r.major) ?? []), r.semester]));
  return [...byMajor.entries()].map(([major, semesters]) => ({ major, text: semestersText(semesters) }));
}

function Row({ label, children }) {
  return (
    <div className="m06-spec__row">
      <dt className="m06-spec__label">{label}</dt>
      <dd className="m06-spec__value">{children}</dd>
    </div>
  );
}

/**
 * Req 19: one course as a pop-up "spec sheet", with Edit (req 20) and Delete (req 21).
 *   course         the course (row data first, then the fresh copy from GET /catalogue/courses/:id)
 *   courseByCode   Map(code -> { _id, code, name }) of the whole catalogue: prerequisite names + switching to one
 *   onOpenCourse   (course) -> show another course in the same pop-up (a prerequisite was clicked)
 *   onEdit / onDelete   the page's existing course form and ConfirmDialog
 *   deleteError    the API's message when a delete failed (e.g. the course is used by an offering)
 *   locked         true while the delete confirmation is open: Escape / outside click then close only that one
 */
export default function CourseDetailsModal({ open, course, courseByCode, onOpenCourse, onClose, onEdit, onDelete, deleteError, locked = false }) {
  if (!course) return null;
  const meta = [typeLabel(course.courseType), `${course.creditHours ?? 0} credit hours`, course.faculty && `${course.faculty} faculty`].filter(Boolean).join(' · ');
  const seasons = course.offeringSeasons ?? [];
  const majors = takenBy(course.recommendedFor);
  const prereqs = course.prerequisites ?? [];

  return (
    <Modal
      open={open}
      onClose={locked ? () => {} : onClose}
      width={640}
      className="m06-course"
      title={
        <span className="m06-course__head">
          <span className="m06-course__code ot-mono">{course.code}</span>
          <span className="m06-course__name">{course.name}</span>
        </span>
      }
      description={<span className="m06-course__meta">{meta}</span>}
    >
      <dl className="m06-spec">
        <Row label="Each week">
          <span className="m06-hours">
            {SESSIONS.map((s) => {
              const h = Number(course[s.key] ?? 0);
              return (
                <span key={s.key} className={h > 0 ? 'm06-hours__box' : 'm06-hours__box is-none'}>
                  <span className="m06-hours__label">{s.label}</span>
                  <strong className="m06-hours__value">{h > 0 ? `${h} h` : '–'}</strong>
                </span>
              );
            })}
          </span>
        </Row>

        <Row label="Taken by">
          {majors.length ? (
            <span className="m06-lines">
              {majors.map((m) => (
                <span key={m.major}>
                  <strong>{m.major}</strong> · {m.text}
                </span>
              ))}
            </span>
          ) : (
            <span className="m06-muted">Not set</span>
          )}
        </Row>

        <Row label="Offered in">
          <span className="m06-seasons">
            {SEASON_OPTIONS.map(seasonValue).map((season) => {
              const on = seasons.includes(season);
              return (
                <span key={season} className={on ? 'm06-season is-on' : 'm06-season'}>
                  {on && <Icon name="check" size={12} />}
                  {season}
                  <span className="ot-sr-only">{on ? ' (offered)' : ' (not offered)'}</span>
                </span>
              );
            })}
          </span>
        </Row>

        <Row label="Prerequisites">
          {prereqs.length ? (
            <span className="m06-lines">
              {prereqs.map((code) => {
                const target = courseByCode?.get(code);
                return target ? (
                  <button key={code} type="button" className="m06-prereq" onClick={() => onOpenCourse(target)}>
                    <span className="ot-mono m06-prereq__code">{code}</span>
                    <span className="m06-prereq__name">{target.name}</span>
                  </button>
                ) : (
                  <span key={code} className="m06-prereq is-static">
                    <span className="ot-mono m06-prereq__code">{code}</span>
                  </span>
                );
              })}
            </span>
          ) : (
            'None'
          )}
        </Row>
      </dl>

      {deleteError && (
        <Alert tone="danger" title={`${course.code} was not deleted`}>
          {deleteError}
        </Alert>
      )}

      <div className="m06-course__foot">
        <Button variant="danger" icon="trash" className="m06-course__delete" onClick={() => onDelete(course)}>
          Delete course
        </Button>
        <span className="m06-course__spacer" />
        <Button variant="ghost" onClick={onClose}>
          Close
        </Button>
        <Button variant="primary" icon="pencil" onClick={() => onEdit(course)}>
          Edit course
        </Button>
      </div>
    </Modal>
  );
}
