/**
 * MODULE 1 (Sprint 2): tiny CSV writer for the exports (reqs 126, 127). Only the Module 1 owner edits this file.
 *
 *   sendCsv(res, 'activity-history', [{ header: 'Student ID', value: (row) => row.studentId }, ...], rows);
 *
 * - Quotes every cell, doubles inner quotes (RFC 4180) and uses CRLF line endings.
 * - Starts with a UTF-8 BOM so Excel shows Arabic names and "—" correctly.
 * - Cells that start with = + - @ (or a tab / CR) get a leading ' so a spreadsheet never runs them as a formula
 *   (CSV injection). Numbers are written as numbers.
 */
import { UNIVERSITY_TIMEZONE } from '../constants/enums.js';

const FORMULA_START = /^[=+\-@\t\r]/;

function cell(value) {
  if (value === null || value === undefined) return '""';
  if (typeof value === 'number' && Number.isFinite(value)) return String(value);
  let text = value instanceof Date ? value.toISOString() : String(value);
  if (FORMULA_START.test(text)) text = `'${text}`;
  return `"${text.replace(/"/g, '""')}"`;
}

export function toCsv(columns, rows) {
  const lines = [columns.map((c) => cell(c.header)).join(',')];
  for (const row of rows) lines.push(columns.map((c) => cell(c.value(row))).join(','));
  return `﻿${lines.join('\r\n')}\r\n`;
}

/** "activity-history-2026-11-12.csv" */
export function csvFileName(base, at = new Date()) {
  return `${base}-${at.toISOString().slice(0, 10)}.csv`;
}

export function sendCsv(res, base, columns, rows) {
  res.setHeader('Content-Type', 'text/csv; charset=utf-8');
  res.setHeader('Content-Disposition', `attachment; filename="${csvFileName(base)}"`);
  res.setHeader('Cache-Control', 'no-store');
  res.send(toCsv(columns, rows));
}

/** Dates in exports use the university's timezone, e.g. "2026-11-04 14:05". */
export function formatCairo(value) {
  if (!value) return '';
  const d = new Date(value);
  if (Number.isNaN(d.getTime())) return '';
  const parts = Object.fromEntries(
    new Intl.DateTimeFormat('en-GB', {
      timeZone: UNIVERSITY_TIMEZONE,
      year: 'numeric',
      month: '2-digit',
      day: '2-digit',
      hour: '2-digit',
      minute: '2-digit',
      hourCycle: 'h23',
    })
      .formatToParts(d)
      .map((p) => [p.type, p.value])
  );
  return `${parts.year}-${parts.month}-${parts.day} ${parts.hour}:${parts.minute}`;
}
