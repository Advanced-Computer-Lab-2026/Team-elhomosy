import { useState } from 'react';
import { Button, useToast } from '../../../components/ui';
import { errorMessage } from '../../../api/client';

/**
 * MODULE 1 (reqs 126, 127): one "Export CSV" button.
 *   onExport  () => Promise<fileName>  (e.g. () => downloadActivityHistory(queryString))
 *   disabled  true when there is nothing to export
 * Success and errors are shown as toasts, so the page keeps its own error area for loading problems.
 */
export default function ExportButton({ onExport, disabled = false, size = 'md', label = 'Export CSV' }) {
  const toast = useToast();
  const [busy, setBusy] = useState(false);

  const run = async () => {
    setBusy(true);
    try {
      const name = await onExport();
      toast(`Downloaded ${name}`);
    } catch (err) {
      toast(errorMessage(err), { tone: 'danger' });
    } finally {
      setBusy(false);
    }
  };

  return (
    <Button size={size} icon="download" onClick={run} loading={busy} disabled={disabled || busy}>
      {label}
    </Button>
  );
}
