import { useEffect, useState } from "react";
import { Alert, Card, EmptyState, PageHeader, Spinner } from "../../../components/ui";
import { errorMessage } from "../../../api/client";
import { fetchHistory } from "../api";
import TranscriptPanel from "../components/TranscriptPanel";

/**
 * MODULE 10, reqs 55-56: the advising student's transcript, a tab of Academics.
 * Choose an attended academic year, see its Winter, Spring, Summer and makeup results, and download it as a PDF.
 */
export default function TranscriptPage() {
  const [years, setYears] = useState(null);
  const [error, setError] = useState("");

  useEffect(() => {
    let alive = true;
    fetchHistory("me")
      .then((h) => alive && setYears(h.transcriptYears ?? []))
      .catch((err) => alive && setError(errorMessage(err)));
    return () => {
      alive = false;
    };
  }, []);

  return (
    <>
      <PageHeader title="Transcript" subtitle="Choose an academic year to see its results and download them as a PDF." />
      {error && <Alert tone="danger">{error}</Alert>}
      {!error && !years && (
        <Card>
          <Spinner />
        </Card>
      )}
      {years && years.length === 0 && (
        <Card>
          <EmptyState icon="file" title="No transcript yet" description="Results appear here after your first graded term." />
        </Card>
      )}
      {years && years.length > 0 && <TranscriptPanel studentId="me" years={years} />}
    </>
  );
}
