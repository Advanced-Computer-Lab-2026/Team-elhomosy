import { useState } from 'react';
import { Badge, Button, EmptyState, Icon, useToast } from '../../../components/ui';
import { errorMessage } from '../../../api/client';
import TermPicker from './TermPicker';
import { gradeTone, formatGpa } from '../recordLabels';

/**
 * MODULE 10 (reqs 54-56): the Terms tab of the advising student's Academic history. ONE card:
 *  - header: the Term dropdown (grouped by academic year, newest first), Term GPA and credit-hours chips, and the
 *    "<year> transcript (PDF)" button (req 56, the existing pdf/transcriptPdf.js; one academic year per PDF).
 *    The in-progress term has no results yet, so it says "Transcript available once results are out".
 *  - body: the selected term's courses as cards (code, name, credit hours, grade). A failed / unattended course has
 *    a faint red border and its note: "Must retake", "Retaken in <term> → <grade>" or "Retaking now in <term>".
 *   sections, current, mustRetake: from useStudentRecord · transcripts: { [academicYear]: transcript response }
 *   value / onChange: the selected term id ('current' or a section id), kept in the URL by the page
 */

const yearOf = (label) => /(\d{4}\/\d{4})/.exec(label)?.[1] ?? '';
const isFailed = (r) => r.status === 'failed' || r.status === 'unattended';
const hours = (n) => `${n} ${n === 1 ? 'credit hour' : 'credit hours'}`;

/** The grade chip (also used by the All courses table). */
export function GradeChip({ row }) {
  if (row.status === 'in_progress') return <Badge tone="info" dot={false}>In progress</Badge>;
  return (
    <Badge tone={gradeTone(row.grade, row.status)} dot={false}>
      {row.status === 'unattended' ? `${row.grade} (unattended)` : row.grade}
    </Badge>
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

export default function SemesterCards({ sections, current, mustRetake, transcripts, value, onChange }) {
  const toast = useToast();
  const [busy, setBusy] = useState(false);

  if (!current && sections.length === 0) {
    return (
      <div className="m10-hist-card">
        <EmptyState icon="book" title="No courses yet" description="Your terms appear here once you are registered for courses." />
      </div>
    );
  }

  const groups = termGroups(sections, current);
  const selectedId = value === 'current' && current ? 'current' : sections.some((s) => s.id === value) ? value : current ? 'current' : sections[0].id;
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
    <section className="m10-hist-card" aria-label="Courses by term">
      <div className="m10-hist-termbar">
        <TermPicker groups={groups} value={selectedId} onChange={onChange} />
        <div className="m10-hist-termbar__chips">
          <span className="m10-hist-chip">
            <span className="m10-hist-chip__label">Term GPA</span>
            {isCurrent ? 'In progress' : formatGpa(term.gpa)}
          </span>
          <span className="m10-hist-chip">{hours(term.creditHours)}</span>
        </div>
        <div className="m10-hist-termbar__action">
          {canDownload ? (
            <Button icon="download" loading={busy} onClick={download}>
              {term.academicYear} transcript (PDF)
            </Button>
          ) : (
            <span className="m10-hist-hint">
              <Icon name="clock" size={14} /> Transcript available once results are out
            </span>
          )}
        </div>
      </div>

      {term.rows.length ? (
        <ul className="m10-hist-courses">
          {term.rows.map((r) => {
            const note = noteOf(r, mustRetake);
            return (
              <li key={r.id} className={`m10-hist-course${isFailed(r) ? ' is-failed' : ''}`}>
                <div className="m10-hist-course__top">
                  <span className="m10-hist-course__code">{r.courseCode}</span>
                  <GradeChip row={r} />
                </div>
                <span className="m10-hist-course__name">{r.displayName ?? r.courseName}</span>
                <span className="m10-hist-course__meta">{hours(r.creditHours)}</span>
                {note && <span className="m10-hist-course__note">{note}</span>}
              </li>
            );
          })}
        </ul>
      ) : (
        <EmptyState icon="book" title="No courses in this term" />
      )}
    </section>
  );
}
