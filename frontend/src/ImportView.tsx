// "Import words" tab, only shown to users with the Contributor role.
import { useMsal } from '@azure/msal-react';
import { useCallback, useEffect, useState } from 'react';
import * as api from './api';
import type { ImportRow } from './api';
import { getApiToken } from './auth';
import { track } from './analytics';

const sleep = (ms: number) => new Promise((r) => setTimeout(r, ms));

export default function ImportView() {
  const { instance } = useMsal();
  const [file, setFile] = useState<File | null>(null);
  const [busy, setBusy] = useState(false);
  const [message, setMessage] = useState<string | null>(null);
  const [history, setHistory] = useState<ImportRow[]>([]);

  const refresh = useCallback(async () => {
    setHistory(await api.listImports(await getApiToken(instance)));
  }, [instance]);

  useEffect(() => {
    refresh().catch(() => setMessage('Could not load your imports.'));
  }, [refresh]);

  async function upload() {
    if (!file) return;
    setBusy(true);
    try {
      const token = await getApiToken(instance);
      setMessage('Uploading to the private S3 bucket…');
      const id = await api.uploadWordList(token, file);

      // The S3 upload EVENT starts the Lambda on AWS. We poll our API every
      // 2 s until the Lambda has reported back (max ~1 minute).
      setMessage(`Uploaded. Import #${id} is being processed on AWS Lambda…`);
      for (let i = 0; i < 30; i++) {
        await sleep(2000);
        const row = await api.getImport(await getApiToken(instance), id);
        if (row.status === 'done') {
          setMessage(`Import #${id} finished: ${row.rowsOk} new words added, ${row.rowsFailed} rows rejected.`);
          // GA4 custom event: the upload that triggered the AWS Lambda
          track('upload_wordlist', { rows_ok: row.rowsOk ?? 0, rows_failed: row.rowsFailed ?? 0 });
          break;
        }
        if (row.status === 'failed') {
          setMessage(`Import #${id} failed. Check the file format.`);
          break;
        }
      }
      await refresh();
    } catch (err) {
      setMessage((err as Error).message);
    } finally {
      setBusy(false);
    }
  }

  return (
    <section className="import">
      <p className="message">
        Upload a CSV file with the columns <code>lang,headword,part_of_speech,translation,example</code>.
        Rows with the same word become extra translations.
      </p>
      <div className="uploader">
        <input type="file" accept=".csv,text/csv" onChange={(e) => setFile(e.target.files?.[0] ?? null)} />
        <button className="signin" disabled={!file || busy} onClick={upload}>
          {busy ? 'Working…' : 'Upload'}
        </button>
      </div>
      {message && <p className="message">{message}</p>}

      {history.length > 0 && (
        <table className="imports">
          <thead>
            <tr>
              <th>#</th>
              <th>Status</th>
              <th>Added</th>
              <th>Rejected</th>
              <th>Date</th>
            </tr>
          </thead>
          <tbody>
            {history.map((h) => (
              <tr key={h.id}>
                <td>{h.id}</td>
                <td>{h.status}</td>
                <td>{h.rowsOk ?? '—'}</td>
                <td>{h.rowsFailed ?? '—'}</td>
                <td>{new Date(h.createdAt).toLocaleString()}</td>
              </tr>
            ))}
          </tbody>
        </table>
      )}
    </section>
  );
}
