import { PutObjectCommand, S3Client } from '@aws-sdk/client-s3';
import { getSignedUrl } from '@aws-sdk/s3-request-presigner';
import { config } from '../config.js';
import { getPool, sql } from '../db.js';
import { addWord, wordExists, type NewWord } from './dictionary.js';

const s3 = new S3Client({ region: config.aws.region });

export interface ImportRow {
  id: number;
  status: 'pending' | 'processing' | 'done' | 'failed';
  rowsOk: number | null;
  rowsFailed: number | null;
  createdAt: string;
}

// 1) Record the import, 2) create a PRE-SIGNED URL: a temporary link that lets
// the browser upload ONE file to ONE key in the private bucket, for 5 minutes,
// without the browser ever having AWS credentials.
export async function createImport(oid: string): Promise<{ importId: number; uploadUrl: string }> {
  const pool = await getPool();
  const inserted = await pool
    .request()
    .input('oid', sql.UniqueIdentifier, oid)
    .query<{ id: number }>(`
      INSERT INTO imports (user_oid, s3_key) OUTPUT INSERTED.id VALUES (@oid, N'');`);
  const importId = inserted.recordset[0].id;
  const key = `uploads/${importId}.csv`; // the Lambda finds the import id in the name

  await pool
    .request()
    .input('id', sql.Int, importId)
    .input('key', sql.NVarChar(400), key)
    .query('UPDATE imports SET s3_key = @key WHERE id = @id;');

  const uploadUrl = await getSignedUrl(
    s3,
    new PutObjectCommand({ Bucket: config.aws.uploadBucket, Key: key, ContentType: 'text/csv' }),
    { expiresIn: 300 },
  );
  return { importId, uploadUrl };
}

const columns = `id, status, rows_ok AS rowsOk, rows_failed AS rowsFailed, created_at AS createdAt`;

export async function listImports(oid: string): Promise<ImportRow[]> {
  const pool = await getPool();
  const result = await pool
    .request()
    .input('oid', sql.UniqueIdentifier, oid)
    .query<ImportRow>(`SELECT TOP (10) ${columns} FROM imports WHERE user_oid = @oid ORDER BY id DESC;`);
  return result.recordset;
}

export async function getImport(oid: string, id: number): Promise<ImportRow | null> {
  const pool = await getPool();
  const result = await pool
    .request()
    .input('oid', sql.UniqueIdentifier, oid)
    .input('id', sql.Int, id)
    .query<ImportRow>(`SELECT ${columns} FROM imports WHERE id = @id AND user_oid = @oid;`);
  return result.recordset[0] ?? null;
}

// Called (through the internal route) by the AWS Lambda when it has finished.
export async function completeImport(
  id: number,
  result: { status: 'done' | 'failed'; words: NewWord[]; rowsFailed: number; reportKey?: string },
): Promise<{ added: number; skipped: number } | null> {
  const pool = await getPool();
  const exists = await pool.request().input('id', sql.Int, id).query('SELECT 1 AS x FROM imports WHERE id = @id;');
  if (exists.recordset.length === 0) return null;

  let added = 0;
  let skipped = 0;
  for (const word of result.words) {
    if (await wordExists(word)) skipped++;
    else {
      await addWord(word);
      added++;
    }
  }

  await pool
    .request()
    .input('id', sql.Int, id)
    .input('status', sql.VarChar(20), result.status)
    .input('ok', sql.Int, added)
    .input('failed', sql.Int, result.rowsFailed)
    .input('report', sql.NVarChar(400), result.reportKey ?? null)
    .query('UPDATE imports SET status = @status, rows_ok = @ok, rows_failed = @failed, report_key = @report WHERE id = @id;');

  return { added, skipped };
}
