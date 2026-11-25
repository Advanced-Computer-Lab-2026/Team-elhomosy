import { EmptyState, Note } from '../../../components/ui';
import { CourseRow } from './SemesterCards';

/**
 * MODULE 10 (req 54): two tabs of the advising student's Academic history.
 *  - MandatorySubjects ("Mandatory subjects" tab): courses never passed whose latest attempt failed or was
 *    unattended (useStudentRecord's mustRetake), as rows like the Terms tab.
 *  - RemainingCourses ("Remaining" tab): the major's curriculum courses that are neither passed nor in progress,
 *    open elective slots and the bachelor project (history.remaining), or a note when no major is declared yet.
 *    Mandatory subjects are not repeated there.
 *   remaining   history.remaining = { declared, items }
 *   mustRetake  Map courseCode -> latest failed / unattended attempt
 */
export function MandatorySubjects({ mustRetake }) {
  const retakes = [...mustRetake.values()];
  return (
    <section className="m10-x-sec" aria-labelledby="m10-retake-title">
      <div className="m10-x-sec__head">
        <h2 id="m10-retake-title">Courses to retake</h2>
        <p>Failed or not attended, and not passed since.</p>
      </div>
      {retakes.length ? (
        <ul className="m10-x-rows">
          {retakes.map((r) => (
            <CourseRow
              key={r.courseCode}
              row={r}
              note={`${r.status === 'unattended' ? 'Unattended' : 'Failed'} in ${r.termLabel}. Must retake`}
            />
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
    <section className="m10-x-sec" aria-labelledby="m10-curriculum-title">
      <div className="m10-x-sec__head">
        <h2 id="m10-curriculum-title">Courses still to take</h2>
        {remaining.declared && (
          <p>
            {curriculum.length} left in your curriculum. Courses to retake are in Mandatory subjects.
          </p>
        )}
      </div>
      {!remaining.declared ? (
        <Note>Your remaining courses will appear once your major is declared.</Note>
      ) : curriculum.length ? (
        <ul className="m10-x-rows">
          {curriculum.map((r) => (
            <li key={`${r.kind}-${r.courseCode}-${r.courseName}`} className="m10-x-row m10-x-row--plain">
              <span className="m10-x-row__code">{r.courseCode ?? '—'}</span>
              <span className="m10-x-row__main">
                <span className="m10-x-row__name">{r.courseName}</span>
                <span className="m10-x-row__sub">
                  {[
                    r.semester != null && `Semester ${r.semester}`,
                    r.prerequisitesText || (r.prerequisites?.length ? `Needs ${r.prerequisites.join(', ')}` : null),
                    r.offeringSeasons?.length ? `Offered ${r.offeringSeasons.join(', ')}` : null,
                  ]
                    .filter(Boolean)
                    .join(', ')}
                </span>
              </span>
              <span className="m10-x-row__hours">{r.creditHours != null ? `${r.creditHours} h` : ''}</span>
            </li>
          ))}
        </ul>
      ) : (
        <EmptyState icon="grad" title="Nothing left to take" />
      )}
    </section>
  );
}
