// Routes about the signed-in user. Every route here is protected: the
// preHandler runs first and only a valid Entra user token gets through.
import type { FastifyInstance } from 'fastify';
import { createVerifier, requireUser } from '../auth.js';
import { config } from '../config.js';
import { addFavorite, listFavorites, removeFavorite, upsertUser } from '../services/favorites.js';

export async function meRoutes(app: FastifyInstance) {
  const verify = createVerifier({ tenantId: config.entra.tenantId, audience: config.entra.apiClientId });
  const auth = requireUser(verify);

  // Make sure the user exists in our database before any favorite is touched
  // onRequest = the earliest stage: reject strangers BEFORE the body is read
  app.addHook('onRequest', auth);
  app.addHook('preHandler', async (request) => {
    if (request.user) await upsertUser(request.user);
  });

  // Who am I? The front end uses the roles to decide what to show.
  app.get('/api/me', async (request) => request.user);

  app.get('/api/me/favorites', async (request) => ({ favorites: await listFavorites(request.user!.oid) }));

  app.post<{ Body: { entryId: number } }>(
    '/api/me/favorites',
    {
      schema: {
        body: {
          type: 'object',
          required: ['entryId'],
          properties: { entryId: { type: 'integer', minimum: 1 } },
        },
      },
    },
    async (request, reply) => {
      const ok = await addFavorite(request.user!.oid, request.body.entryId);
      if (!ok) return reply.code(404).send({ error: 'Entry not found' });
      return reply.code(201).send({ entryId: request.body.entryId });
    },
  );

  app.delete<{ Params: { entryId: number } }>(
    '/api/me/favorites/:entryId',
    { schema: { params: { type: 'object', properties: { entryId: { type: 'integer', minimum: 1 } } } } },
    async (request, reply) => {
      await removeFavorite(request.user!.oid, request.params.entryId);
      return reply.code(204).send();
    },
  );
}
