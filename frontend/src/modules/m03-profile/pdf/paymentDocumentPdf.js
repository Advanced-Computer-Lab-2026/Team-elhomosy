import { PAYMENT_METHOD_LABELS } from '../labels';
import { formatMoney as money } from '../../../utils/format';

/**
 * MODULE 3, req 94: a payment receipt or a deferred-payment confirmation as a PDF.
 *   downloadPaymentDocumentPdf(document)   // document = the response of GET /profile/my-payments/:id/document
 * A deferred confirmation is never titled a receipt and never says paid.
 * PDF colours are RGB numbers because jsPDF cannot read the CSS tokens (same approach as Module 10's transcript).
 */

const MARGIN = 15; // mm
const TEXT = 20;
const MUTED = 95;
const HEAD_FILL = 238;
const KIND_LABELS = { repeated: 'Repeated course', new: 'New course' };


const date = (d) => (d ? new Date(d).toLocaleDateString('en-GB', { day: 'numeric', month: 'short', year: 'numeric' , timeZone: 'Africa/Cairo' }) : '—');

export const documentTitle = (d) => (d.type === 'receipt' ? 'Payment receipt' : 'Deferred-payment confirmation');

/** The label / value rows shown on screen and in the PDF. */
export function documentRows(d) {
  const common = [
    ['Student', `${d.student.fullName} (${d.student.studentId ?? '—'})`],
    ['Extra hours request', d.request.reference ?? '—'],
  ];
  if (d.type === 'receipt') {
    return [
      ...common,
      ['Payment method', PAYMENT_METHOD_LABELS[d.method] ?? '—'],
      ['Transaction reference', d.transactionReference],
      ['Payment reference', d.reference],
      ['Amount paid', money(d.amountPaid)],
      ['Paid on', date(d.paidAt)],
      ...(d.refundedAt ? [['Refunded on', date(d.refundedAt)]] : []),
    ];
  }
  return [
    ...common,
    ['Deferred-charge reference', d.reference],
    ['Installment', d.installment ?? '—'],
    ['Amount due', money(d.amountDue)],
    ['Confirmation date', date(d.confirmedAt)],
  ];
}

/** Builds the PDF and starts the download, e.g. receipt-PAY-0025-2.pdf or deferred-confirmation-DEF-0024.pdf */
export async function downloadPaymentDocumentPdf(d) {
  // jsPDF is loaded only now, when a PDF is made (it is not part of the app's first download)
  const [{ jsPDF }, { default: autoTable }] = await Promise.all([import('jspdf'), import('jspdf-autotable')]);
  const doc = new jsPDF({ unit: 'mm', format: 'a4' });
  const pageWidth = doc.internal.pageSize.getWidth();

  // ---- Title
  doc.setTextColor(TEXT);
  doc.setFont('helvetica', 'bold').setFontSize(16);
  doc.text('German University in Cairo', MARGIN, 20);
  doc.setFont('helvetica', 'normal').setFontSize(12);
  doc.text(documentTitle(d), MARGIN, 27);
  if (d.type === 'deferred_confirmation') {
    doc.setFontSize(9.5).setTextColor(MUTED);
    doc.text('Not a receipt. This amount has not been paid; it is due with the installment below.', MARGIN, 33);
  }
  if (d.refundedAt) {
    doc.setFontSize(9.5).setTextColor(MUTED);
    doc.text('This payment was refunded to the student wallet.', MARGIN, 33);
  }

  // ---- Details
  autoTable(doc, {
    startY: 38,
    theme: 'plain',
    margin: { left: MARGIN, right: MARGIN },
    styles: { fontSize: 11, cellPadding: 1.2, textColor: TEXT },
    columnStyles: { 0: { textColor: MUTED, cellWidth: 50 } },
    body: documentRows(d),
  });

  // ---- The itemized request (req 88)
  if (d.request.courses.length) {
    autoTable(doc, {
      startY: doc.lastAutoTable.finalY + 8,
      theme: 'grid',
      margin: { left: MARGIN, right: MARGIN },
      styles: { fontSize: 11, cellPadding: 1.8, textColor: TEXT, lineColor: 210, lineWidth: 0.2 },
      headStyles: { fillColor: HEAD_FILL, textColor: TEXT, fontStyle: 'bold' },
      columnStyles: { 2: { halign: 'right' }, 3: { halign: 'right' }, 4: { halign: 'right' } },
      head: [['Course', 'Type', 'Credit hours', 'Price per hour', 'Subtotal']],
      body: d.request.courses.map((c) => [`${c.code} ${c.name}`, KIND_LABELS[c.kind] ?? c.kind, String(c.creditHours), money(c.pricePerHour), money(c.subtotal)]),
    });
  }

  // ---- Footer
  doc.setFont('helvetica', 'normal').setFontSize(8.5).setTextColor(MUTED);
  const footerY = doc.internal.pageSize.getHeight() - 10;
  doc.text(`Generated on ${date(new Date())}`, MARGIN, footerY);
  doc.text(d.student.email ?? '', pageWidth - MARGIN, footerY, { align: 'right' });

  doc.save(`${d.type === 'receipt' ? 'receipt' : 'deferred-confirmation'}-${d.reference}.pdf`);
}
