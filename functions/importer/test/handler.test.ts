// Runs the real handler with fake AWS clients and a fake network, to check
// the whole sequence: read file -> write report -> get token -> call API.
import { beforeEach, describe, expect, it, vi } from 'vitest';

const sent: { name: string; input: any }[] = [];

vi.mock('@aws-sdk/client-s3', () => ({
  S3Client: class {
    send(cmd: any) {
      sent.push({ name: cmd.constructor.name, input: cmd.input });
      if (cmd.constructor.name === 'GetObjectCommand') {
        return { Body: { transformToString: async () => 'lang,headword,part_of_speech,translation,example\ntr,kalem,noun,pen,\nxx,bad,noun,bad,\n' } };
      }
      return {};
    }
  },
  GetObjectCommand: class GetObjectCommand { constructor(public input: any) {} },
  PutObjectCommand: class PutObjectCommand { constructor(public input: any) {} },
}));

vi.mock('@aws-sdk/client-secrets-manager', () => ({
  SecretsManagerClient: class {
    send() {
      return { SecretString: JSON.stringify({ tenantId: 't', clientId: 'c', clientSecret: 's', scope: 'api://x/.default' }) };
    }
  },
  GetSecretValueCommand: class GetSecretValueCommand { constructor(public input: any) {} },
}));

const fetchMock = vi.fn(async (url: string, _init?: RequestInit) => {
  if (url.includes('oauth2/v2.0/token')) return new Response(JSON.stringify({ access_token: 'tok', expires_in: 3600 }));
  return new Response('{}', { status: 200 });
});
vi.stubGlobal('fetch', fetchMock);
process.env.API_URL = 'https://api.example';
process.env.SECRET_ARN = 'arn:secret';

const { handler } = await import('../src/index.js');

function s3Event(key: string, size = 100) {
  return { Records: [{ s3: { bucket: { name: 'bucket' }, object: { key, size } } }] } as any;
}

describe('handler', () => {
  beforeEach(() => {
    sent.length = 0;
    fetchMock.mockClear();
  });

  it('reads the upload, writes a report and sends valid words to the API with a token', async () => {
    await handler(s3Event('uploads/42.csv'));

    expect(sent.map((c) => c.name)).toEqual(['GetObjectCommand', 'PutObjectCommand']);
    expect(sent[1].input.Key).toBe('reports/42.json');

    const apiCall = fetchMock.mock.calls.find(([url]) => url.startsWith('https://api.example'))!;
    expect(apiCall[0]).toBe('https://api.example/internal/imports/42/result');
    const init = apiCall[1] as RequestInit;
    expect((init.headers as Record<string, string>).Authorization).toBe('Bearer tok');
    const body = JSON.parse(init.body as string);
    expect(body.status).toBe('done');
    expect(body.words.map((w: any) => w.headword)).toEqual(['kalem']);
    expect(body.rowsFailed).toBe(1);
  });

  it('ignores files outside uploads/', async () => {
    await handler(s3Event('reports/42.json'));
    expect(sent).toHaveLength(0);
  });

  it('reports "failed" for files that are too large', async () => {
    await expect(handler(s3Event('uploads/7.csv', 5_000_000))).rejects.toThrow(/larger/);
    const apiCall = fetchMock.mock.calls.find(([url]) => url.includes('/internal/imports/7/result'))!;
    expect(JSON.parse((apiCall[1] as RequestInit).body as string).status).toBe('failed');
  });
});
