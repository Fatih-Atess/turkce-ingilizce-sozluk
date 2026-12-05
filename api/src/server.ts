// Entry point: builds the web server, registers routes, starts listening.
import Fastify from 'fastify';
import { config } from './config.js';
import { dictionaryRoutes } from './routes/dictionary.js';

const app = Fastify({ logger: true }); // logs every request as JSON

// Health check: Azure will call this to see if the container is alive
app.get('/health', async () => ({ status: 'ok' }));

await app.register(dictionaryRoutes);

// 0.0.0.0 = accept connections from outside the container, not only localhost
await app.listen({ port: config.port, host: '0.0.0.0' });
