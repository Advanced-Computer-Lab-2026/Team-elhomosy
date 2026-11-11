import { useEffect, useState } from 'react';
import api, { errorMessage } from '../../../api/client';
import { Modal, Button, KeyValue, Note, Alert, Spinner } from '../../../components/ui';
import { documentTitle, documentRows, downloadPaymentDocumentPdf } from '../pdf/paymentDocumentPdf';

/**
 * Req 94: view a payment receipt or a deferred-payment confirmation, and download it as a PDF.
 *   <PaymentDocumentModal recordId={id} open={open} onClose={...} />
 */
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

  return (
    <Modal
      open={open}
      onClose={onClose}
      icon="file"
      title={document ? documentTitle(document) : 'Payment document'}
      width={560}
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
      <div className="ot-col">
        {error && <Alert tone="danger">{error}</Alert>}
        {!document && !error && <Spinner label="Loading…" />}
        {document && (
          <>
            {document.type === 'deferred_confirmation' && (
              <Note>Not a receipt. This amount has not been paid; it is due with the installment below.</Note>
            )}
            {document.refundedAt && <Note>This payment was refunded to your wallet.</Note>}
            <div className="ot-grid ot-grid--2">
              {documentRows(document).map(([label, value]) => (
                <KeyValue key={label} label={label} value={value} />
              ))}
            </div>
          </>
        )}
      </div>
    </Modal>
  );
}
