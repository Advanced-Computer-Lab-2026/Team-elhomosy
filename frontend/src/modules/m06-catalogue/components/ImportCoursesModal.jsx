import { useEffect, useState } from 'react';
import { Alert, Button, DataTable, FileDropzone, Modal } from '../../../components/ui';
import { errorMessage } from '../../../api/client.js';
import { importCourseCsv, previewCourseImport } from '../coursesApi.js';

// A starter file the admin can download, showing every column and the ";" lists.
const TEMPLATE = [
  'code,name,lecture_hours,tutorial_hours,lab_hours,credit_hours,course_type,faculty,recommended_for,offering_seasons,prerequisites',
  'CSEN 704,Advanced Computer Lab,2,2,0,4,core,MET,CS:7;DMET:7,Winter;Spring,CSEN 102;CSEN 202',
  'ELEC 101,Elective name,2,2,0,4,elective,MET,CS:9,Winter,',
].join('\n');

function downloadTemplate() {
  const blob = new Blob([TEMPLATE], { type: 'text/csv' });
  const url = URL.createObjectURL(blob);
  const link = document.createElement('a');
  link.href = url;
  link.download = 'courses-template.csv';
  link.click();
  URL.revokeObjectURL(url);
}

const errorColumns = [
  { key: 'row', header: 'Row', width: 70, render: (e) => e.row },
  { key: 'column', header: 'Column', width: 180, render: (e) => <span className="ot-mono">{e.column || '–'}</span> },
  { key: 'message', header: 'Problem', render: (e) => e.message },
];

/**
 * Req 128: import courses from a CSV file.
 * 1) the file is checked on the server without saving anything (preview),
 * 2) the errors, if any, are listed by row and column,
 * 3) "Import" is only available when every row is valid, and then saves them all.
 */
export default function ImportCoursesModal({ open, onClose, onImported }) {
  const [fileName, setFileName] = useState('');
  const [csv, setCsv] = useState('');
  const [preview, setPreview] = useState(null);
  const [checking, setChecking] = useState(false);
  const [importing, setImporting] = useState(false);
  const [error, setError] = useState('');

  // Start fresh every time the dialog opens
  useEffect(() => {
    if (open) {
      setFileName('');
      setCsv('');
      setPreview(null);
      setError('');
    }
  }, [open]);

  const handleFile = async (file) => {
    if (!file) return;
    setError('');
    setPreview(null);
    setFileName(file.name);
    try {
      setChecking(true);
      const text = await file.text();
      setCsv(text);
      if (text.trim() === '') {
        setError('The file is empty. Download the template to see the columns.');
        return;
      }
      setPreview(await previewCourseImport(text));
    } catch (err) {
      setError(errorMessage(err));
    } finally {
      setChecking(false);
    }
  };

  const doImport = async () => {
    try {
      setImporting(true);
      setError('');
      const result = await importCourseCsv(csv);
      onImported(result);
    } catch (err) {
      // The server checks again; if something changed it answers 400 with the error list
      const data = err?.response?.data;
      if (data?.errors) setPreview({ valid: false, ...data });
      setError(errorMessage(err));
    } finally {
      setImporting(false);
    }
  };

  const busy = checking || importing;
  const missingColumns = preview?.missingColumns ?? [];
  const fileError = preview?.fileError ?? '';
  const fileProblem = missingColumns.length > 0 || Boolean(fileError); // the file itself, not its rows
  const hasErrors = preview && !preview.valid && !fileProblem;
  const rows = preview?.rows ?? 0;
  const rowsWord = `${rows} row${rows === 1 ? '' : 's'}`;
  const rowErrors = (preview?.errors ?? []).map((e, i) => ({ ...e, id: i }));

  return (
    <Modal
      open={open}
      onClose={() => !busy && onClose()}
      icon="upload"
      title="Import Courses from CSV"
      description="New codes are created, existing codes are updated. No duplicates."
      req="128"
      width={720}
      footer={
        <>
          <Button variant="ghost" onClick={onClose} disabled={busy}>
            Cancel
          </Button>
          <Button
            variant="primary"
            icon="upload"
            onClick={doImport}
            loading={importing}
            disabled={!preview?.valid || busy}
          >
            {preview?.valid ? `Import ${rows} row${rows === 1 ? '' : 's'}` : 'Import'}
          </Button>
        </>
      }
    >
      <div style={{ display: 'flex', flexDirection: 'column', gap: 'var(--space-4)' }}>
        <FileDropzone
          accept=".csv,text/csv"
          fileName={fileName}
          meta={checking ? 'Checking the file...' : preview ? `${rowsWord} · ${missingColumns.length ? 'required columns missing' : 'required columns found'}` : undefined}
          onFile={handleFile}
        />

        <div>
          <Button size="sm" icon="download" onClick={downloadTemplate}>
            Download template
          </Button>
        </div>

        {error && !hasErrors && <Alert tone="danger">{error}</Alert>}

        {missingColumns.length > 0 && (
          <Alert tone="danger" title="This doesn't look like a course file">
            Missing columns: {missingColumns.join(', ')}. Download the template to see the columns a course file needs.
          </Alert>
        )}
        {!missingColumns.length && fileError && <Alert tone="danger">{fileError} Download the template to see the columns.</Alert>}

        {preview?.valid && (
          <Alert tone="success">
            {rows} row{rows === 1 ? '' : 's'} ready: {preview.toCreate} new, {preview.toUpdate} will be updated.
          </Alert>
        )}

        {hasErrors && (
          <>
            <Alert tone="danger">
              {preview.rowsWithErrors} row{preview.rowsWithErrors === 1 ? ' has' : 's have'} errors. Nothing will be
              imported until they are fixed.
            </Alert>
            <DataTable columns={errorColumns} rows={rowErrors} rowKey="id" />
            {preview.errorCount > rowErrors.length && (
              <div style={{ fontSize: 13, opacity: 0.75 }}>
                Showing the first {rowErrors.length} of {preview.errorCount} problems. Row numbers match your spreadsheet
                (the header is row 1).
              </div>
            )}
          </>
        )}
      </div>
    </Modal>
  );
}
