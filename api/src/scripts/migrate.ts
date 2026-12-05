// npm run db:migrate  (local development)
import { config } from '../config.js';
import { getPool } from '../db.js';
import { runMigrations } from '../migrations.js';

// Local only: the SQL Server container starts with no database, so create it.
// In Azure, Terraform creates the database (DB_CREATE is not set there).
if (process.env.DB_CREATE === 'true') {
  const master = await getPool('master');
  await master
    .request()
    .query(`IF DB_ID('${config.db.database}') IS NULL CREATE DATABASE [${config.db.database}];`);
  await master.close();
}

await runMigrations();
await (await getPool()).close();
