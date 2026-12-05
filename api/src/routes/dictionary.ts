// Route layer: only HTTP concerns. Read the request, validate it, call the
// service, choose the status code. No SQL here.
import type { FastifyInstance } from 'fastify';
import { getEntry, searchWords, type Lang } from '../services/dictionary.js';

export async function dictionaryRoutes(app: FastifyInstance) {
  // GET /api/search?q=elma&dir=tr-en
  app.get<{ Querystring: { q: string; dir: 'tr-en' | 'en-tr' } }>(
    '/api/search',
    {
      // Fastify rejects bad input with 400 before our code runs
      schema: {
        querystring: {
          type: 'object',
          required: ['q'],
          properties: {
            q: { type: 'string', minLength: 1, maxLength: 100 },
            dir: { type: 'string', enum: ['tr-en', 'en-tr'], default: 'tr-en' },
          },
        },
      },
    },
    async (request) => {
      const lang: Lang = request.query.dir === 'en-tr' ? 'en' : 'tr';
      const results = await searchWords(request.query.q, lang);
      return { query: request.query.q, dir: request.query.dir, results };
    },
  );

  // GET /api/entries/42
  app.get<{ Params: { id: number } }>(
    '/api/entries/:id',
    {
      schema: {
        params: {
          type: 'object',
          properties: { id: { type: 'integer', minimum: 1 } },
        },
      },
    },
    async (request, reply) => {
      const entry = await getEntry(request.params.id);
      if (!entry) return reply.code(404).send({ error: 'Entry not found' });
      return entry;
    },
  );
}
