import api from '../../api/client';

/**
 * MODULE 1 (Sprint 2): every call to the activity-history API lives here, so pages never write URLs themselves.
 * Reqs 122-127. queryString: search, action, from, to (ISO timestamps), student, page, limit.
 * Returns { items, total, page, limit }.
 */
export async function fetchActivityHistory(queryString) {
  const { data } = await api.get(`/auth/activity-history?${queryString}`);
  return data;
}

/** "activity-history.csv" -> "activity-history-2026-11-12.csv" (local date). */
function datedName(fileName) {
  const d = new Date();
  const day = `${d.getFullYear()}-${String(d.getMonth() + 1).padStart(2, '0')}-${String(d.getDate()).padStart(2, '0')}`;
  return fileName.replace(/\.csv$/, `-${day}.csv`);
}

/**
 * Downloads a CSV from the API (the login cookie / dev token go with it) and saves it in the browser.
 * When the API refuses (e.g. 400 "Too many entries"), the JSON error inside the blob is turned back into a message.
 */
async function downloadCsv(url, fallbackName) {
  try {
    const res = await api.get(url, { responseType: 'blob' });
    const disposition = res.headers?.['content-disposition'] ?? '';
    // The server names the file (e.g. activity-history-2026-11-12.csv). If the browser can't read that header
    // (API on another origin without Access-Control-Expose-Headers), use the same name with today's date.
    const name = /filename="?([^"]+)"?/.exec(disposition)?.[1] ?? datedName(fallbackName);
    const href = URL.createObjectURL(res.data);
    const link = document.createElement('a');
    link.href = href;
    link.download = name;
    document.body.appendChild(link);
    link.click();
    link.remove();
    setTimeout(() => URL.revokeObjectURL(href), 1000);
    return name;
  } catch (err) {
    const blob = err?.response?.data;
    if (blob instanceof Blob) {
      try {
        const body = JSON.parse(await blob.text());
        if (body?.message) err.response.data = body;
      } catch {
        /* not JSON: keep the original error */
      }
    }
    throw err;
  }
}

/** Req 126: the displayed activity history (same search / filters, every page) as a CSV file. */
export function downloadActivityHistory(queryString) {
  const p = new URLSearchParams(queryString);
  p.delete('page');
  p.delete('limit');
  return downloadCsv(`/auth/activity-history/export?${p.toString()}`, 'activity-history.csv');
}

/** Req 122: the Coordinator's pending-work dashboard. Returns { items, total, page, limit, summary, options }. */
export async function fetchPendingWork(queryString) {
  const { data } = await api.get(`/auth/pending-work?${queryString}`);
  return data;
}

/** Req 127: the financial records the export will hold. Returns { items, total, page, limit, totalAmount }. */
export async function fetchFinancialExportPreview(queryString) {
  const { data } = await api.get(`/auth/financial-records/export/preview?${queryString}`);
  return data;
}

/** Req 127: the filtered extra hours financial records as a CSV file. */
export function downloadFinancialRecords(queryString) {
  const p = new URLSearchParams(queryString);
  p.delete('page');
  p.delete('limit');
  return downloadCsv(`/auth/financial-records/export?${p.toString()}`, 'financial-records.csv');
}
