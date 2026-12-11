// Word-list imports.
//  - /api/imports...            : signed-in users with the Contributor role
//  - /internal/imports/:id/...  : ONLY the AWS Lambda (application token)
import type { FastifyInstance } from 'fastify';
import { createVerifier, requireAppRole, requireRole, requireUser } from '../auth.js';
import { config } from '../config.js';
import { upsertUser } from '../services/favorites.js';
import { completeImport, createImport, getImport, listImports } from '../services/imports.js';

export async function importRoutes(app: FastifyInstance) {
  const verify = createVerifier({ tenantId: config.entra.tenantId, audience: config.entra.apiClientId });

  // ---- user side (its own plugin, so these hooks do not touch /internal) ----
  await app.register(async (user) => {
    // onRequest = the earliest stage: reject strangers BEFORE the body is read
    user.addHook('onRequest', requireUser(verify));
    user.addHook('onRequest', requireRole('Contributor'));
    user.addHook('preHandler', async (request) => upsertUser(request.user!));

    // Step 1 of an upload: returns the import id and a 5-minute upload URL
    user.post('/api/imports', async (request, reply) => {
      const created = await createImport(request.user!.oid);
      return reply.code(201).send(created);
    });

    user.get('/api/imports', async (request) => ({ imports: await listImports(request.user!.oid) }));

    user.get<{ Params: { id: number } }>(
      '/api/imports/:id',
      { schema: { params: { type: 'object', properties: { id: { type: 'integer', minimum: 1 } } } } },
      async (request, reply) => {
        const row = await getImport(request.user!.oid, request.params.id);
        if (!row) return reply.code(404).send({ error: 'Import not found' });
        return row;
      },
    );
  });

  // ---- machine side: called by the AWS Lambda ----
  await app.register(async (internal) => {
    internal.addHook('onRequest', requireAppRole(verify, 'Importer.Write'));

    internal.post<{
      Params: { id: number };
      Body: { status: 'done' | 'failed'; words: any[]; rowsFailed: number; reportKey?: string };
    }>(
      '/internal/imports/:id/result',
      {
        schema: {
          params: { type: 'object', properties: { id: { type: 'integer', minimum: 1 } } },
          body: {
            type: 'object',
            required: ['status', 'words', 'rowsFailed'],
            properties: {
              status: { type: 'string', enum: ['done', 'failed'] },
              rowsFailed: { type: 'integer', minimum: 0 },
              reportKey: { type: 'string', maxLength: 400 },
              words: {
                type: 'array',
                maxItems: 5000,
                items: {
                  type: 'object',
                  required: ['lang', 'headword', 'translations'],
                  properties: {
                    lang: { type: 'string', enum: ['tr', 'en'] },
                    headword: { type: 'string', minLength: 1, maxLength: 200 },
                    partOfSpeech: { type: ['string', 'null'], maxLength: 30 },
                    translations: {
                      type: 'array',
                      minItems: 1,
                      items: {
                        type: 'object',
                        required: ['text'],
                        properties: {
                          text: { type: 'string', minLength: 1, maxLength: 300 },
                          example: { type: ['string', 'null'], maxLength: 500 },
                        },
                      },
                    },
                  },
                },
              },
            },
          },
        },
        bodyLimit: 5 * 1024 * 1024, // up to 5 MB of JSON from the Lambda
      },
      async (request, reply) => {
        const result = await completeImport(request.params.id, request.body);
        if (!result) return reply.code(404).send({ error: 'Import not found' });
        request.log.info({ importId: request.params.id, ...result }, 'import completed');
        return result;
      },
    );
  });
}
