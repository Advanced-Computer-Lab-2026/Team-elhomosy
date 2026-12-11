import { useState } from 'react';
import { Badge, Button, DataTable, EmptyState, Icon, useToast } from '../../../components/ui';
import { errorMessage } from '../../../api/client';
import TermPicker from './TermPicker';
import { gradeTone, formatGpa, PROBATION_GPA } from '../recordLabels';
import { assistTarget } from '../../../assistant/driver/assistId';

/**
 * MODULE 10 (reqs 54-56): the Terms tab of the advising student's Academic history.
 *  - head: the term name IS the dropdown (grouped by academic year, newest first), with "Term GPA x, N credit hours"
 *    under it, and the "<year> transcript (PDF)" button (req 56, the existing pdf/transcriptPdf.js; one academic year
 *    per PDF). The in-progress term has no results yet, so it says "Transcript available once results are out".
 *  - body: the selected term's courses as rows (code, name, credit hours, grade). A failed / unattended course has a
 *    red edge and its note: "Must retake", "Retaken in <term> → <grade>" or "Retaking now in <term>".
 *    The staff variant (the Transcript tab) shows them in the same DataTable as the Current tab instead, so the two
 *    tabs look alike and a whole term fits on screen; the grade is coloured text (red when failed).
 *   sections, current, mustRetake: from useStudentRecord · transcripts: { [academicYear]: transcript response }
 *   value / onChange: the selected term id ('current' or a section id), kept in the URL by the page
 */

const yearOf = (label) => /(\d{4}\/\d{4})/.exec(label)?.[1] ?? '';
const isFailed = (r) => r.status === 'failed' || r.status === 'unattended';
const hours = (n) => `${n} ${n === 1 ? 'credit hour' : 'credit hours'}`;

/** The grade chip (kept for any other page that uses it). */
export function GradeChip({ row }) {
  if (row.status === 'in_progress') return <Badge tone="info" dot={false}>In progress</Badge>;
  return (
    <Badge tone={gradeTone(row.grade, row.status)} dot={false}>
      {row.status === 'unattended' ? `${row.grade} (unattended)` : row.grade}
    </Badge>
  );
}

/** The grade as plain coloured text (used by the Academic history rows and table). */
export function GradeText({ row }) {
  if (row.status === 'in_progress') return <span className="m10-x-grade is-info">In progress</span>;
  return (
    <span className={`m10-x-grade is-${gradeTone(row.grade, row.status)}`}>
      {row.grade}
      {row.status === 'unattended' && <small> unattended</small>}
    </span>
  );
}

/** The note under a failed course, or null. */
function noteOf(row, mustRetake) {
  if (!isFailed(row)) return null;
  if (row.retake?.status === 'in_progress') return `Retaking now in ${row.retake.termLabel}`;
  if (row.retake) return `Retaken in ${row.retake.termLabel} → ${row.retake.grade}`;
  if (mustRetake.get(row.courseCode) === row) return 'Must retake';
  return null;
}

/** The terms as dropdown groups: one per academic year, newest first, the in-progress term on top of its year. */
export function termGroups(sections, current) {
  const entries = [
    ...(current ? [{ id: 'current', label: current.label, year: yearOf(current.label), meta: `In progress · ${current.creditHours} h` }] : []),
    ...sections.map((s) => ({ id: s.id, label: s.label, year: s.academicYear, meta: `GPA ${formatGpa(s.gpa)} · ${s.creditHours} h` })),
  ];
  const groups = [];
  for (const e of entries) {
    let g = groups.find((x) => x.year === e.year);
    if (!g) groups.push((g = { year: e.year, options: [] }));
    g.options.push(e);
  }
  return groups.sort((a, b) => b.year.localeCompare(a.year));
}

/** One course row, shared by the Terms and Mandatory subjects tabs. */
export function CourseRow({ row, note, flat = false }) {
  return (
    <li className={`m10-x-row${isFailed(row) && !flat ? ' is-failed' : ''}`} {...assistTarget('history.course', row.courseCode)}>
      <span className="m10-x-row__code">{row.courseCode}</span>
      <span className="m10-x-row__main">
        <span className="m10-x-row__name">{row.displayName ?? row.courseName}</span>
        {note && <span className="m10-x-row__note">{note}</span>}
      </span>
      <span className="m10-x-row__hours">{row.creditHours} h</span>
      <GradeText row={row} />
    </li>
  );
}

export default function SemesterCards({ sections, current, mustRetake, transcripts, value, onChange, variant }) {
  const staff = variant === 'staff'; // staff view: totals under the rows instead of the GPA line under the term name
  const toast = useToast();
  const [busy, setBusy] = useState(false);

  if (staff) current = null; // the staff Transcript lists past terms only: the running term is on the Current tab
  if (!current && sections.length === 0) {
    return (
      <section className="m10-x-sec">
        <EmptyState icon="book" title="No graded terms yet" description={staff ? 'Past terms appear here once their results are out.' : 'Your terms appear here once you are registered for courses.'} />
      </section>
    );
  }

  const groups = termGroups(sections, current);
  // the student's own page opens on the running term; the staff view opens on the latest graded term (it has the totals and the PDF)
  const latestRegular = sections.find((s) => !s.key.endsWith('makeup')) ?? sections[0];
  const fallbackId = current && !(staff && sections.length) ? 'current' : latestRegular.id;
  const selectedId = value === 'current' && current ? 'current' : sections.some((s) => s.id === value) ? value : fallbackId;
  const isCurrent = selectedId === 'current';
  const term = isCurrent ? { label: current.label, gpa: null, creditHours: current.creditHours, rows: current.rows, academicYear: yearOf(current.label) } : sections.find((s) => s.id === selectedId);
  const canDownload = !isCurrent && Boolean(transcripts[term.academicYear]);

  const download = async () => {
    setBusy(true);
    try {
      const { downloadTranscriptPdf } = await import('../pdf/transcriptPdf'); // loaded only when needed
      downloadTranscriptPdf(transcripts[term.academicYear]);
    } catch (err) {
      toast(`The PDF could not be created: ${errorMessage(err)}`, { tone: 'danger' });
    } finally {
      setBusy(false);
    }
  };

  return (
    <section className={`m10-x-sec${staff ? ' m10-x-sec--flat' : ''}`} aria-label="Courses by term">
      <div className="m10-x-sec__head m10-x-sec__head--row">
        <div className="m10-x-termhead">
          <TermPicker groups={groups} value={selectedId} onChange={onChange} variant="heading" />
          {!staff && (
          <p>
            {isCurrent ? (
              `${hours(term.creditHours)}. Term GPA once results are out.`
            ) : (
              <>
                Term GPA <b className={term.gpa >= PROBATION_GPA ? 'm10-x-warn' : ''}>{formatGpa(term.gpa)}</b>, {hours(term.creditHours)}
              </>
            )}
          </p>
          )}
        </div>
        {canDownload ? (
          <Button icon="download" loading={busy} onClick={download}>
            {term.academicYear} transcript (PDF)
          </Button>
        ) : (
          <span className="m10-x-hint">
            <Icon name="clock" size={14} /> Transcript available once results are out
          </span>
        )}
      </div>

      {term.rows.length && staff ? (
        // the Transcript tab: the same table as the Current tab (Code · Course · Credit hours), plus the grade; the whole
        // term on one page, in compact rows (m10-s-trans) so it fits the screen
        <div className="m10-s-trans">
          <DataTable
            caption={`${term.label} transcript`}
            rows={term.rows}
            rowKey="id"
            columns={[
              { key: 'courseCode', header: 'Code', width: 120, render: (r) => <span className="ot-mono">{r.courseCode}</span> },
              { key: 'courseName', header: 'Course', render: (r) => r.displayName ?? r.courseName },
              { key: 'creditHours', header: 'Credit hours', align: 'right', width: 120 },
              { key: 'grade', header: 'Grade', align: 'right', width: 110, render: (r) => <GradeText row={r} /> },
            ]}
          />
        </div>
      ) : term.rows.length ? (
        <ul className="m10-x-rows">
          {term.rows.map((r) => (
            <CourseRow key={r.id} row={r} note={staff ? null : noteOf(r, mustRetake)} flat={staff} />
          ))}
        </ul>
      ) : (
        <EmptyState icon="book" title="No courses in this term" />
      )}
      {staff && !isCurrent && term.rows.length > 0 && (
        // under the table: the term's totals, on the right
        <div className="m10-s-total">
          <span className="m10-s-total__nums">
            <span>
              <small>Total</small>
              <b>{term.creditHours} h</b>
            </span>
            <span>
              <small>GPA</small>
              <b className={term.gpa >= PROBATION_GPA ? 'is-probation' : ''}>{formatGpa(term.gpa)}</b>
            </span>
          </span>
        </div>
      )}
    </section>
  );
}
