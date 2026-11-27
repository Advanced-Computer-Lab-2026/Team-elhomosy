import { useEffect, useState } from 'react';
import { errorMessage } from '../../api/client';
import { fetchHistory, fetchTranscript } from './api';

/**
 * MODULE 10 (reqs 54-56): everything the advising student's merged Academic history page needs, from the existing
 * APIs only (no backend change):
 *   GET /academic/me/history                 summary, current courses, remaining courses, transcriptYears
 *   GET /academic/me/transcript?year=...     one call per transcript year: sections with GPA and every attempt
 *                                            (passed, failed and unattended, makeups in their own sections)
 * Returns { loading, error, history, transcripts, sections, current, rows, mustRetake }:
 *   transcripts  { [academicYear]: transcript response }   (the PDF is built from these, unchanged)
 *   sections     one per transcript section, NEWEST first: { id, label, academicYear, key, gpa, creditHours, order, rows }
 *   current      { label, creditHours, rows } for the in-progress term, or null
 *   rows         every attempt flattened (sections + current), for the "All courses" table
 *   mustRetake   Map courseCode -> the latest failed / unattended attempt, for courses never passed and not in progress
 * Each row: { id, courseCode, courseName, displayName, creditHours, grade, status, termLabel, order, retake }
 *   retake: the course's NEXT attempt after a failed / unattended one: { termLabel, grade, status } (or null)
 */

// Section order inside one academic year (same as the transcript API).
const SECTION_ORDER = ['winter', 'winter_makeup', 'spring', 'summer', 'spring_makeup'];
const order = (academicYear, key) => Number(academicYear.slice(0, 4)) * 10 + SECTION_ORDER.indexOf(key);
const isFailed = (r) => r.status === 'failed' || r.status === 'unattended';

/** Regular terms only (no makeups): the points of the GPA chart. */
export const REGULAR_SECTION_KEYS = ['winter', 'spring', 'summer'];

function buildRecord(history, transcripts) {
  const sections = [];
  for (const [academicYear, t] of Object.entries(transcripts)) {
    for (const s of t.sections) {
      const label = `${s.label} ${academicYear}`;
      const o = order(academicYear, s.key);
      sections.push({
        id: `${academicYear}-${s.key}`,
        label,
        academicYear,
        key: s.key,
        gpa: s.gpa,
        creditHours: s.creditHours,
        order: o,
        rows: s.rows.map((r) => ({ ...r, id: `${academicYear}-${s.key}-${r.courseCode}`, termLabel: label, order: o })),
      });
    }
  }
  sections.sort((a, b) => b.order - a.order);

  // The in-progress term comes after every graded section.
  const currentRows = (history.current ?? []).map((c) => ({
    id: `current-${c.courseCode}`,
    courseCode: c.courseCode,
    courseName: c.courseName,
    displayName: c.courseName,
    creditHours: c.creditHours,
    grade: null,
    status: 'in_progress',
    termLabel: c.termLabel,
    order: Number.MAX_SAFE_INTEGER,
  }));
  const current = currentRows.length
    ? { label: currentRows[0].termLabel, creditHours: currentRows.reduce((sum, r) => sum + r.creditHours, 0), rows: currentRows }
    : null;

  // "Retaken in <term> -> <grade>": the next attempt of the same course after a failed / unattended one.
  const all = [...sections.flatMap((s) => s.rows), ...currentRows];
  const byCourse = new Map();
  for (const r of all) byCourse.set(r.courseCode, [...(byCourse.get(r.courseCode) ?? []), r]);
  for (const attempts of byCourse.values()) {
    attempts.sort((a, b) => a.order - b.order);
    attempts.forEach((r, i) => {
      const next = attempts[i + 1];
      r.retake = isFailed(r) && next ? { termLabel: next.termLabel, grade: next.grade, status: next.status } : null;
    });
  }

  // Must retake: never passed, not in progress, latest attempt failed / unattended.
  const mustRetake = new Map();
  for (const [code, attempts] of byCourse) {
    const latest = attempts.at(-1);
    if (attempts.some((a) => a.status === 'passed') || !isFailed(latest)) continue;
    mustRetake.set(code, latest);
  }

  return { sections, current, rows: all.sort((a, b) => b.order - a.order || a.courseCode.localeCompare(b.courseCode)), mustRetake };
}

export default function useStudentRecord(studentId = 'me') {
  const [state, setState] = useState({ loading: true, error: '' });

  useEffect(() => {
    let cancelled = false; // ignore an old answer that arrives after a newer request
    setState({ loading: true, error: '' });
    (async () => {
      try {
        const history = await fetchHistory(studentId);
        const years = history.transcriptYears ?? [];
        const list = await Promise.all(years.map((y) => fetchTranscript(studentId, y)));
        const transcripts = Object.fromEntries(list.map((t) => [t.academicYear, t]));
        if (!cancelled) setState({ loading: false, error: '', history, transcripts, ...buildRecord(history, transcripts) });
      } catch (err) {
        if (!cancelled) setState({ loading: false, error: errorMessage(err) });
      }
    })();
    return () => {
      cancelled = true;
    };
  }, [studentId]);

  return state;
}
