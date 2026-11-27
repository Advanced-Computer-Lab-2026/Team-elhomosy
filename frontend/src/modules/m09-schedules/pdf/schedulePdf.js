import { jsPDF } from 'jspdf';
import autoTable from 'jspdf-autotable';

/**
 * MODULE 9: The processed weekly schedule as a PDF.
 * Uses the same dynamic import approach as Module 10 to keep the main page light.
 */

const MARGIN = 15; // mm
const TEXT = 20;
const MUTED = 95;
const HEAD_FILL = 238;

export async function downloadSchedulePdf(schedule) {
  if (!schedule) {
    throw new Error('No schedule data available to export');
  }
  const { student, term, courses } = schedule;
  if (!student) {
    throw new Error('Student information is missing from the schedule');
  }
  const doc = new jsPDF({ unit: 'mm', format: 'a4', orientation: 'landscape' });
  const pageWidth = doc.internal.pageSize.getWidth();
  const generatedOn = new Date().toLocaleDateString('en-GB', { day: 'numeric', month: 'short', year: 'numeric' , timeZone: 'Africa/Cairo' });

  // ---- Title
  doc.setTextColor(TEXT);
  doc.setFont('helvetica', 'bold').setFontSize(16);
  doc.text('German University in Cairo', MARGIN, 20);
  doc.setFont('helvetica', 'normal').setFontSize(12);
  doc.text(`Weekly Schedule · ${term?.name || 'Unknown Term'}`, MARGIN, 27);

  // ---- Student header
  autoTable(doc, {
    startY: 33,
    theme: 'plain',
    margin: { left: MARGIN, right: MARGIN },
    styles: { fontSize: 11, cellPadding: 1, textColor: TEXT },
    columnStyles: { 0: { textColor: MUTED, cellWidth: 32 }, 2: { textColor: MUTED, cellWidth: 32 } },
    body: [
      ['Full name', student.fullName || 'N/A', 'Student ID', student.studentId || 'N/A'],
      ['GUC email', student.email || 'N/A', 'Major', student.major || 'N/A'],
    ],
  });

  // ---- Weekly Schedule Grid (Mocked as Table for PDF)
  let y = doc.lastAutoTable.finalY + 8;
  doc.setFont('helvetica', 'bold').setFontSize(11).setTextColor(TEXT);
  doc.text('Weekly Time Slots', MARGIN, y);

  // Map of days for the header
  const days = ['Sunday', 'Monday', 'Tuesday', 'Wednesday', 'Thursday'];

  // We will group slots by day to create a readable summary
  const scheduleByDay = {};
  days.forEach(day => scheduleByDay[day] = []);

  courses.forEach(c => {
    c.slots.forEach(s => {
      // Convert slot number back to time (approximate as we don't have the config here)
      const times = ['08:00-10:00', '10:00-12:00', '12:00-14:00', '14:00-16:00', '16:00-18:00'];
      const timeStr = times[s.slot - 1] || 'TBA';
      scheduleByDay[s.day].push(`${c.courseCode} (${timeStr}, ${s.room})`);
    });
  });

  autoTable(doc, {
    startY: y + 2,
    theme: 'grid',
    margin: { left: MARGIN, right: MARGIN },
    styles: { fontSize: 11, cellPadding: 1, textColor: TEXT, lineColor: 210, lineWidth: 0.2 },
    headStyles: { fillColor: HEAD_FILL, textColor: TEXT, fontStyle: 'bold' },
    head: [['Day', 'Sessions']],
    body: days.map(day => [
      day,
      scheduleByDay[day].length > 0 ? scheduleByDay[day].join('\\n') : 'No sessions'
    ]),
  });

  // ---- Footer
  const pages = doc.getNumberOfPages();
  for (let p = 1; p <= pages; p++) {
    doc.setPage(p);
    doc.setFont('helvetica', 'normal').setFontSize(8.5).setTextColor(MUTED);
    const footerY = doc.internal.pageSize.getHeight() - 10;
    doc.text(`Generated on ${generatedOn}`, MARGIN, footerY);
    doc.text(`Page ${p} of ${pages}`, pageWidth - MARGIN, footerY, { align: 'right' });
  }

  doc.save(`schedule-${student.studentId || 'unknown'}-${(term?.name || 'schedule').replace(/\s+/g, '_')}.pdf`);
}
