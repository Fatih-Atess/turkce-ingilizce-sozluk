// Applies every db/migrations/*.sql file that has not been applied yet, in
// name order, and records it in the schema_migrations table. Running it twice
// is safe: already-applied files are skipped (same idea as terraform apply).
import { readdir, readFile } from 'node:fs/promises';
import path from 'node:path';
import { config } from '../config.js';
import { getPool, sql } from '../db.js';

const migrationsDir = path.resolve(import.meta.dirname, '../../../db/migrations');

// Local only: the SQL Server container starts with no database, so create it.
// In Azure, Terraform creates the database (DB_CREATE is not set there).
if (process.env.DB_CREATE === 'true') {
  const master = await getPool('master');
  await master
    .request()
    .query(`IF DB_ID('${config.db.database}') IS NULL CREATE DATABASE [${config.db.database}];`);
  await master.close();
}

const pool = await getPool();
await pool.request().query(`
  IF OBJECT_ID('schema_migrations') IS NULL
    CREATE TABLE schema_migrations (
      name NVARCHAR(200) PRIMARY KEY,
      applied_at DATETIME2 NOT NULL DEFAULT SYSUTCDATETIME()
    );`);

const applied = new Set(
  (await pool.request().query<{ name: string }>('SELECT name FROM schema_migrations')).recordset.map((r) => r.name),
);
const files = (await readdir(migrationsDir)).filter((f) => f.endsWith('.sql')).sort();

for (const file of files) {
  if (applied.has(file)) {
    console.log(`skip   ${file}`);
    continue;
  }
  const body = await readFile(path.join(migrationsDir, file), 'utf8');
  const tx = new sql.Transaction(pool);
  await tx.begin();
  try {
    await new sql.Request(tx).batch(body);
    await new sql.Request(tx).input('name', sql.NVarChar(200), file).query('INSERT INTO schema_migrations (name) VALUES (@name)');
    await tx.commit();
    console.log(`apply  ${file}`);
  } catch (err) {
    await tx.rollback();
    throw err;
  }
}

await pool.close();
