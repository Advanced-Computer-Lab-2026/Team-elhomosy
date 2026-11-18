import { Badge, EmptyState, Note } from '../../../components/ui';
import { GradeChip } from './SemesterCards';

/**
 * MODULE 10 (req 54): two tabs of the advising student's Academic history.
 *  - MandatorySubjects ("Mandatory subjects" tab): courses never passed whose latest attempt failed or was
 *    unattended (useStudentRecord's mustRetake), as cards.
 *  - RemainingCourses ("Remaining" tab): the major's curriculum courses that are neither passed nor in progress,
 *    open elective slots and the bachelor project (history.remaining), or a note when no major is declared yet.
 *    Mandatory subjects are not repeated there.
 *   remaining   history.remaining = { declared, items }
 *   mustRetake  Map courseCode -> latest failed / unattended attempt
 */
export function MandatorySubjects({ mustRetake }) {
  const retakes = [...mustRetake.values()];
  return (
      <section className="m10-hist-card" aria-labelledby="m10-retake-title">
        <div className="m10-hist-card__head">
          <h3 id="m10-retake-title">Mandatory subjects</h3>
          {retakes.length > 0 && <Badge tone="danger" dot={false}>{retakes.length}</Badge>}
        </div>
        {retakes.length ? (
          <ul className="m10-hist-courses">
            {retakes.map((r) => (
              <li key={r.courseCode} className="m10-hist-course is-failed">
                <div className="m10-hist-course__top">
                  <span className="m10-hist-course__code">{r.courseCode}</span>
                  <GradeChip row={r} />
                </div>
                <span className="m10-hist-course__name">{r.displayName ?? r.courseName}</span>
                <span className="m10-hist-course__meta">
                  {r.creditHours} credit hours · {r.status === 'unattended' ? 'Unattended' : 'Failed'} in {r.termLabel}
                </span>
              </li>
            ))}
          </ul>
        ) : (
          <EmptyState icon="checkCircle" title="No mandatory subjects" description="Every course you took is passed or in progress." />
        )}
      </section>
  );
}

export function RemainingCourses({ remaining, mustRetake }) {
  const curriculum = (remaining.items ?? []).filter((r) => !(r.kind === 'course' && mustRetake.has(r.courseCode)));
  return (
      <section className="m10-hist-card" aria-labelledby="m10-curriculum-title">
        <div className="m10-hist-card__head">
          <h3 id="m10-curriculum-title">Curriculum courses</h3>
          {remaining.declared && <span className="m10-hist-hint">{curriculum.length} left</span>}
        </div>
        {!remaining.declared ? (
          <Note>Your remaining courses will appear once your major is declared.</Note>
        ) : curriculum.length ? (
          <ul className="m10-hist-plain">
            {curriculum.map((r) => (
              <li key={`${r.kind}-${r.courseCode}-${r.courseName}`} className="m10-hist-plain__row">
                <span className="m10-hist-plain__code">{r.courseCode ?? '—'}</span>
                <span className="m10-hist-plain__main">
                  <span className="m10-hist-plain__name">{r.courseName}</span>
                  <span className="m10-hist-plain__sub">
                    {[
                      r.semester != null && `Semester ${r.semester}`,
                      r.prerequisitesText || (r.prerequisites?.length ? `Needs ${r.prerequisites.join(', ')}` : null),
                      r.offeringSeasons?.length ? `Offered ${r.offeringSeasons.join(', ')}` : null,
                    ]
                      .filter(Boolean)
                      .join(' · ')}
                  </span>
                </span>
                <span className="m10-hist-plain__hours">{r.creditHours != null ? `${r.creditHours} h` : ''}</span>
              </li>
            ))}
          </ul>
        ) : (
          <EmptyState icon="grad" title="Nothing left to take" />
        )}
      </section>
  );
}
