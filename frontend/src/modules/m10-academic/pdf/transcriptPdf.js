import { jsPDF } from 'jspdf';
import autoTable from 'jspdf-autotable';

/**
 * MODULE 10, req 56: the displayed transcript as a PDF.
 *   downloadTranscriptPdf(transcript)   // transcript = the response of GET /academic/:id/transcript?year=
 * It uses exactly the data on screen (same sections, rows and section GPAs), which comes from the protected API,
 * so a student can only ever export their own transcript.
 * PDF colours are RGB numbers because jsPDF cannot read the CSS tokens; the PDF stays black, white and grey.
 */

const MARGIN = 15; // mm
const TEXT = 20;
const MUTED = 95;
const HEAD_FILL = 238;

const formatGpa = (gpa) => (gpa != null ? Number(gpa).toFixed(2) : '—');

/** Builds the PDF and starts the download, e.g. transcript-58-10231-2024-2025.pdf */
export function downloadTranscriptPdf(transcript) {
  const { student, academicYear, sections } = transcript;
  const doc = new jsPDF({ unit: 'mm', format: 'a4' });
  const pageWidth = doc.internal.pageSize.getWidth();
  const generatedOn = new Date().toLocaleDateString('en-GB', { day: 'numeric', month: 'short', year: 'numeric' , timeZone: 'Africa/Cairo' });

  // ---- Title
  doc.setTextColor(TEXT);
  doc.setFont('helvetica', 'bold').setFontSize(16);
  doc.text('German University in Cairo', MARGIN, 20);
  doc.setFont('helvetica', 'normal').setFontSize(12);
  doc.text(`Academic transcript · ${academicYear}`, MARGIN, 27);

  // ---- Student header (two columns of label / value)
  autoTable(doc, {
    startY: 33,
    theme: 'plain',
    margin: { left: MARGIN, right: MARGIN },
    styles: { fontSize: 11, cellPadding: 1, textColor: TEXT },
    columnStyles: { 0: { textColor: MUTED, cellWidth: 32 }, 2: { textColor: MUTED, cellWidth: 32 } },
    body: [
      ['Full name', student.fullName, 'Student ID', student.studentId],
      ['GUC email', student.email, 'Faculty', student.faculty],
      ['Major', student.major, 'Current semester', String(student.currentSemester)],
      ['Overall GPA', formatGpa(student.gpa), 'Completed hours', String(student.completedHours)],
    ],
  });

  // ---- One table per section, in the order shown on screen
  let y = doc.lastAutoTable.finalY + 8;
  for (const section of sections) {
    if (y > doc.internal.pageSize.getHeight() - 40) {
      doc.addPage();
      y = 20;
    }
    doc.setFont('helvetica', 'bold').setFontSize(11).setTextColor(TEXT);
    doc.text(section.label, MARGIN, y);
    doc.setFont('helvetica', 'normal').setFontSize(9.5).setTextColor(MUTED);
    doc.text(`Section GPA ${formatGpa(section.gpa)} · ${section.creditHours} credit hours`, pageWidth - MARGIN, y, { align: 'right' });

    autoTable(doc, {
      startY: y + 2,
      theme: 'grid',
      margin: { left: MARGIN, right: MARGIN },
      styles: { fontSize: 11, cellPadding: 1.8, textColor: TEXT, lineColor: 210, lineWidth: 0.2 },
      headStyles: { fillColor: HEAD_FILL, textColor: TEXT, fontStyle: 'bold' },
      columnStyles: { 0: { cellWidth: 28 }, 2: { cellWidth: 26, halign: 'right' }, 3: { cellWidth: 18, halign: 'center' } },
      head: [['Code', 'Course', 'Credit hours', 'Grade']],
      body: section.rows.map((r) => [r.courseCode, r.displayName, String(r.creditHours), r.grade]),
    });
    y = doc.lastAutoTable.finalY + 9;
  }

  // ---- Footer on every page: generated date + page number
  const pages = doc.getNumberOfPages();
  for (let p = 1; p <= pages; p++) {
    doc.setPage(p);
    doc.setFont('helvetica', 'normal').setFontSize(8.5).setTextColor(MUTED);
    const footerY = doc.internal.pageSize.getHeight() - 10;
    doc.text(`Generated on ${generatedOn}`, MARGIN, footerY);
    doc.text(`Page ${p} of ${pages}`, pageWidth - MARGIN, footerY, { align: 'right' });
  }

  doc.save(`transcript-${student.studentId}-${academicYear.replace('/', '-')}.pdf`);
}
