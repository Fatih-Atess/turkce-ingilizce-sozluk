// AWS Lambda: runs automatically when a CSV file lands in uploads/ of the
// private S3 bucket (an S3 "ObjectCreated" EVENT, not an HTTP call).
//
//   1. read the file from S3
//   2. validate it (parse.ts)
//   3. write a report file to reports/ in the same bucket
//   4. get an Entra token for the Lambda's OWN identity (client credentials)
//   5. send the valid words to the Azure API, which saves them in Azure SQL
import { GetObjectCommand, PutObjectCommand, S3Client } from '@aws-sdk/client-s3';
import { GetSecretValueCommand, SecretsManagerClient } from '@aws-sdk/client-secrets-manager';
import type { S3Event } from 'aws-lambda';
import { parseWordList } from './parse.js';

const MAX_BYTES = 1_000_000; // 1 MB is plenty for a word list

// Created once per Lambda container and reused by later invocations
const s3 = new S3Client({});
const secrets = new SecretsManagerClient({});

interface ImporterSecret {
  tenantId: string;
  clientId: string;
  clientSecret: string;
  scope: string; // api://<api client id>/.default
}

// The Entra credentials live in AWS Secrets Manager, never in code or in
// the Lambda's settings. Only the secret's ARN (its address) is configured.
let cachedSecret: ImporterSecret | undefined;
async function getSecret(): Promise<ImporterSecret> {
  if (!cachedSecret) {
    const res = await secrets.send(new GetSecretValueCommand({ SecretId: process.env.SECRET_ARN }));
    cachedSecret = JSON.parse(res.SecretString!) as ImporterSecret;
  }
  return cachedSecret;
}

// OAuth 2.0 client credentials flow: an APPLICATION signs in as itself (no
// user). Entra returns an access token containing roles: ["Importer.Write"].
let cachedToken: { value: string; expiresAt: number } | undefined;
async function getApiToken(): Promise<string> {
  if (cachedToken && cachedToken.expiresAt > Date.now() + 60_000) return cachedToken.value;
  const s = await getSecret();
  const res = await fetch(`https://login.microsoftonline.com/${s.tenantId}/oauth2/v2.0/token`, {
    method: 'POST',
    headers: { 'Content-Type': 'application/x-www-form-urlencoded' },
    body: new URLSearchParams({
      grant_type: 'client_credentials',
      client_id: s.clientId,
      client_secret: s.clientSecret,
      scope: s.scope,
    }),
  });
  if (!res.ok) throw new Error(`Entra token request failed: ${res.status} ${await res.text()}`);
  const body = (await res.json()) as { access_token: string; expires_in: number };
  cachedToken = { value: body.access_token, expiresAt: Date.now() + body.expires_in * 1000 };
  return cachedToken.value;
}

async function reportToApi(importId: number, payload: object): Promise<void> {
  const res = await fetch(`${process.env.API_URL}/internal/imports/${importId}/result`, {
    method: 'POST',
    headers: { Authorization: `Bearer ${await getApiToken()}`, 'Content-Type': 'application/json' },
    body: JSON.stringify(payload),
  });
  if (!res.ok) throw new Error(`API rejected the result: ${res.status} ${await res.text()}`);
}

export async function handler(event: S3Event): Promise<void> {
  for (const record of event.Records) {
    const bucket = record.s3.bucket.name;
    // S3 event keys are URL-encoded ("+" means space)
    const key = decodeURIComponent(record.s3.object.key.replace(/\+/g, ' '));
    const match = key.match(/^uploads\/(\d+)\.csv$/);
    if (!match) {
      console.log(`ignoring ${key}`);
      continue;
    }
    const importId = Number(match[1]);
    console.log(`import ${importId}: processing s3://${bucket}/${key}`);

    try {
      if (record.s3.object.size > MAX_BYTES) throw new Error(`File is larger than ${MAX_BYTES} bytes`);

      const obj = await s3.send(new GetObjectCommand({ Bucket: bucket, Key: key }));
      const csv = await obj.Body!.transformToString('utf-8');
      const { words, errors } = parseWordList(csv);

      // A file PRODUCED by the app, stored privately next to the upload
      const reportKey = `reports/${importId}.json`;
      await s3.send(
        new PutObjectCommand({
          Bucket: bucket,
          Key: reportKey,
          ContentType: 'application/json',
          Body: JSON.stringify({ importId, wordsFound: words.length, rowsFailed: errors.length, errors }, null, 2),
        }),
      );

      await reportToApi(importId, { status: 'done', words, rowsFailed: errors.length, reportKey });
      console.log(`import ${importId}: sent ${words.length} words, ${errors.length} bad rows`);
    } catch (err) {
      console.error(`import ${importId} failed`, err);
      // Tell the API so the user sees "failed" instead of waiting forever
      await reportToApi(importId, { status: 'failed', words: [], rowsFailed: 0 }).catch(() => undefined);
      throw err; // also mark the Lambda run as failed (visible in CloudWatch)
    }
  }
}
