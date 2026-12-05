// npm run db:seed  (local development)
import { getPool } from '../db.js';
import { seedIfEmpty } from '../migrations.js';

await seedIfEmpty();
await (await getPool()).close();
