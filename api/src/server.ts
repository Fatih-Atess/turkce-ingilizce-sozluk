// Entry point: builds the web server, registers routes, starts listening.
import cors from '@fastify/cors';
import Fastify from 'fastify';
import { config } from './config.js';
import { runMigrations, seedIfEmpty } from './migrations.js';
import { dictionaryRoutes } from './routes/dictionary.js';
import { importRoutes } from './routes/imports.js';
import { meRoutes } from './routes/me.js';

const app = Fastify({ logger: true }); // logs every request as JSON

// CORS: browsers block a page on one origin (the front end's address) from
// reading responses from another origin (this API) unless the API says
// "this origin is allowed". We allow only our own front end.
await app.register(cors, { origin: config.allowedOrigins, methods: ['GET', 'POST', 'DELETE'] });

// Health check: Azure calls this to see if the container is alive
app.get('/health', async () => ({ status: 'ok' }));

await app.register(dictionaryRoutes); // public: anyone can search
await app.register(meRoutes); // protected: needs an Entra token
await app.register(importRoutes); // Contributor users + the AWS Lambda

if (config.runMigrations) {
  const log = (msg: string) => app.log.info(msg);
  await runMigrations(log);
  await seedIfEmpty(log);
}

// 0.0.0.0 = accept connections from outside the container, not only localhost
await app.listen({ port: config.port, host: '0.0.0.0' });
