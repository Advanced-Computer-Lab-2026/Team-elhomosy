import { useEffect, useState } from 'react';
import { Alert, Button, Modal, Select } from '../../../components/ui';
import { errorMessage } from '../../../api/client';

/**
 * MODULE 10 (req 56): "Download transcript PDF" asks which academic year, then builds the PDF with the existing
 * pdf/transcriptPdf.js (one academic year per PDF, exactly as before). The transcripts are already loaded by the page.
 *   transcripts  { [academicYear]: transcript response }      years: newest first
 */
export default function TranscriptDownloadModal({ open, onClose, years, transcripts }) {
  const [year, setYear] = useState(years[0] ?? null);
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState('');

  useEffect(() => {
    if (!open) return;
    setYear(years[0] ?? null);
    setError('');
  }, [open, years]);

  const download = async () => {
    setBusy(true);
    setError('');
    try {
      const { downloadTranscriptPdf } = await import('../pdf/transcriptPdf'); // loaded only when needed
      downloadTranscriptPdf(transcripts[year]);
      onClose();
    } catch (err) {
      setError(`The PDF could not be created: ${errorMessage(err)}`);
    } finally {
      setBusy(false);
    }
  };

  return (
    <Modal
      open={open}
      onClose={() => !busy && onClose()}
      title="Download transcript PDF"
      description="Choose the academic year. The PDF has its Winter, Spring, Summer and makeup results."
      icon="download"
      width={440}
      footer={
        <>
          <Button variant="ghost" onClick={onClose} disabled={busy}>
            Cancel
          </Button>
          <Button variant="primary" icon="download" loading={busy} disabled={!year || !transcripts[year]} onClick={download}>
            Download PDF
          </Button>
        </>
      }
    >
      <div className="ot-col">
        <Select label="Academic year" options={years} value={year} onChange={setYear} />
        {error && <Alert tone="danger">{error}</Alert>}
      </div>
    </Modal>
  );
}
