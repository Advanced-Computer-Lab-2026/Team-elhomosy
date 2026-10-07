import { useEffect, useState } from 'react';
import { Card, CardHeader, Select, Button, DataTable, Badge, Alert, Spinner, EmptyState } from '../../../components/ui';
import { errorMessage } from '../../../api/client';
import { fetchTranscript } from '../api';

/**
 * MODULE 10, req 55: pick an attended academic year and see its transcript.
 * Sections come from the API already in order (Winter, Winter makeup, Spring, Summer, Spring makeup),
 * each with its own GPA. years = transcriptYears from the history API, newest first.
 * Req 56: "Download transcript PDF" exports exactly the transcript on screen. The PDF code (jsPDF) is
 * loaded only when the button is clicked, so it doesn't slow down the page.
 */

const isFail = (grade) => grade === 'F' || grade === 'FA';

export default function TranscriptPanel({ studentId, years }) {
  const [year, setYear] = useState(years[0] ?? null);
  const [transcript, setTranscript] = useState(null);
  const [loading, setLoading] = useState(false);
  const [error, setError] = useState('');
  const [downloading, setDownloading] = useState(false);
  const [pdfError, setPdfError] = useState('');

  const downloadPdf = async () => {
    setDownloading(true);
    setPdfError('');
    try {
      const { downloadTranscriptPdf } = await import('../pdf/transcriptPdf');
      downloadTranscriptPdf(transcript);
    } catch (err) {
      setPdfError(`The PDF could not be created: ${errorMessage(err)}`);
    } finally {
      setDownloading(false);
    }
  };

  useEffect(() => {
    if (!year) return undefined;
    let cancelled = false; // ignore an old answer that arrives after a newer request
    setLoading(true);
    setError('');
    fetchTranscript(studentId, year)
      .then((data) => {
        if (!cancelled) setTranscript(data);
      })
      .catch((err) => {
        if (!cancelled) setError(errorMessage(err));
      })
      .finally(() => {
        if (!cancelled) setLoading(false);
      });
    return () => {
      cancelled = true;
    };
  }, [studentId, year]);

  if (years.length === 0) {
    return (
      <Card>
        <CardHeader title="Transcript" icon="file" req="55" />
        <EmptyState icon="file" title="No final results yet" description="The transcript shows years with at least one final result." />
      </Card>
    );
  }

  let body;
  if (loading) body = <Spinner />;
  else if (error) body = <Alert tone="danger">{error}</Alert>;
  else if (transcript) {
    body = transcript.sections.map((s) => (
      <div key={s.key} className="ot-col">
        <CardHeader
          as="h4"
          title={s.label}
          icon="calendar"
          action={
            <span className="ot-muted">
              Section GPA {s.gpa.toFixed(2)} · {s.creditHours} credit hours
            </span>
          }
        />
        <DataTable
          caption={`${s.label} ${transcript.academicYear}`}
          rows={s.rows}
          rowKey={(r) => `${r.courseCode}-${r.makeup ?? 'regular'}`}
          columns={[
            { key: 'courseCode', header: 'Code', width: 120, render: (r) => <span className="ot-mono">{r.courseCode}</span> },
            { key: 'displayName', header: 'Course' },
            { key: 'creditHours', header: 'Credit hours', align: 'right', width: 120 },
            {
              key: 'grade',
              header: 'Grade',
              width: 90,
              render: (r) =>
                isFail(r.grade) ? (
                  <Badge tone="danger" dot={false}>
                    {r.grade}
                  </Badge>
                ) : (
                  r.grade
                ),
            },
          ]}
        />
      </div>
    ));
  }

  return (
    <Card>
      <div className="ot-col">
        <CardHeader
          title="Transcript"
          icon="file"
          req="55"
          action={
            <div className="ot-row" style={{ alignItems: 'flex-end' }}>
              <Select label="Academic year" options={years} value={year} onChange={setYear} width={180} />
              <Button
                variant="primary"
                icon="download"
                loading={downloading}
                disabled={!transcript || loading || Boolean(error)}
                onClick={downloadPdf}
              >
                Download transcript PDF
              </Button>
            </div>
          }
        />
        {pdfError && <Alert tone="danger">{pdfError}</Alert>}
        {body}
      </div>
    </Card>
  );
}
