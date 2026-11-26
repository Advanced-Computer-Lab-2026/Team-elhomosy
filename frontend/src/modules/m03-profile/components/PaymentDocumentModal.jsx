import { useEffect, useState } from 'react';
import api, { errorMessage } from '../../../api/client';
import { Modal, Button, Alert, Spinner } from '../../../components/ui';
import { toneForStatus } from '../../../config/statusTones';
import { documentTitle, documentRows, downloadPaymentDocumentPdf } from '../pdf/paymentDocumentPdf';
import '../house.css';
import '../my-extra-hours.css';

/**
 * Req 94: view a payment receipt or a deferred-payment confirmation, and download it as a PDF.
 *   <PaymentDocumentModal recordId={id} open={open} onClose={...} />
 * Same look as the request pop-up on My extra hours (.m03-ehm): a one-line header (reference + status as coloured
 * text, the amount on the right), one muted line saying what the document is, then hairline label | value rows and
 * the request's courses. The footer is the app's view-only pop-up footer (as Notifications): a ghost Close, then
 * Download PDF. A deferred confirmation is never called a receipt and never says paid.
 */

const KIND_LABELS = { repeated: 'Repeated', new: 'New course' };
const money = (n) => `EGP ${Number(n ?? 0).toLocaleString('en-US')}`;
// Shown in the header or the line under it, so they are not repeated in the rows
const IN_HEADER = new Set(['Extra-hours request', 'Payment reference', 'Deferred-charge reference', 'Amount paid', 'Amount due']);

const statusOf = (d) => (d.type === 'receipt' ? (d.refundedAt ? 'Refunded' : 'Paid') : 'Outstanding');

function subtitle(d) {
  const request = d.request.reference ? ` · ${d.request.reference}` : '';
  if (d.type === 'receipt') return `${documentTitle(d)}${request}`;
  return `${documentTitle(d)}${request} · not a receipt: due with the ${d.installment ?? 'next installment'}`;
}

export default function PaymentDocumentModal({ recordId, open, onClose }) {
  const [document, setDocument] = useState(null);
  const [error, setError] = useState('');

  useEffect(() => {
    if (!open || !recordId) return;
    setDocument(null);
    setError('');
    api
      .get(`/profile/my-payments/${recordId}/document`)
      .then(({ data }) => setDocument(data.document))
      .catch((err) => setError(errorMessage(err)));
  }, [open, recordId]);

  const status = document && statusOf(document);
  const amount = document && (document.type === 'receipt' ? document.amountPaid : document.amountDue);
  const courses = document?.request.courses ?? [];

  return (
    <Modal
      open={open}
      onClose={onClose}
      title={
        document ? (
          <span className="m03-ehm__title">
            <span className="m03-ehm__ref">{document.reference}</span>
            <span className={`m03-ehm__status m03-x-status is-${toneForStatus(status)}`}>{status}</span>
            <span className="m03-ehm__total">
              <strong>{money(amount)}</strong> {document.type === 'receipt' ? (document.refundedAt ? 'refunded' : 'paid') : 'due'}
            </span>
          </span>
        ) : (
          'Payment document'
        )
      }
      description={document ? subtitle(document) : undefined}
      width={640}
      className="m03-ehm m03-doc"
      footer={
        <>
          <Button variant="ghost" onClick={onClose}>
            Close
          </Button>
          <Button variant="primary" icon="download" disabled={!document} onClick={() => downloadPaymentDocumentPdf(document)}>
            Download PDF
          </Button>
        </>
      }
    >
      {error && <Alert tone="danger">{error}</Alert>}
      {!document && !error && <Spinner label="Loading…" />}
      {document && (
        <div className="m03-doc__body">
          <section className="m03-ehm__sec" aria-label="Details">
            <h3 className="m03-ehm__label">Details</h3>
            <dl className="m03-doc__rows">
              {documentRows(document)
                .filter(([label]) => !IN_HEADER.has(label))
                .map(([label, value]) => (
                  <div key={label} className="m03-doc__row">
                    <dt>{label}</dt>
                    <dd>{value}</dd>
                  </div>
                ))}
            </dl>
          </section>

          {courses.length > 0 && (
            <section className="m03-ehm__sec" aria-label="Courses">
              <h3 className="m03-ehm__label">Courses</h3>
              <div className="m03-x-lines" role="table" aria-label={`Courses in ${document.request.reference ?? 'this request'}`}>
                <div className="m03-x-line m03-x-line--head" role="row">
                  <span role="columnheader">Course</span>
                  <span role="columnheader" />
                  <span role="columnheader">Hours</span>
                  <span role="columnheader">Price / h</span>
                  <span role="columnheader">Subtotal</span>
                </div>
                {courses.map((c) => (
                  <div key={`${c.code}-${c.kind}`} className="m03-x-line" role="row">
                    <span className="m03-x-line__code" role="cell">
                      {c.code}
                    </span>
                    <span className="m03-x-line__main" role="cell">
                      <span className="m03-x-line__name">{c.name || c.code}</span>
                      <span className="m03-x-line__kind">{KIND_LABELS[c.kind] ?? c.kind}</span>
                    </span>
                    <span className="m03-x-line__num" role="cell">
                      {c.creditHours}
                    </span>
                    <span className="m03-x-line__num" role="cell">
                      {money(c.pricePerHour)}
                    </span>
                    <span className="m03-x-line__num m03-x-line__sub" role="cell">
                      {money(c.subtotal)}
                    </span>
                  </div>
                ))}
              </div>
            </section>
          )}
        </div>
      )}
    </Modal>
  );
}
