// Database setup used both by the npm scripts (local) and by the server at
// startup (Azure). Both functions are safe to run many times.
import { readdir, readFile } from 'node:fs/promises';
import path from 'node:path';
import { config } from './config.js';
import { getPool, sql } from './db.js';
import { addWord, type NewWord } from './services/dictionary.js';

// Applies every db/migrations/*.sql file that has not been applied yet, in
// name order, and records it in schema_migrations (same idea as terraform apply:
// only the difference is executed).
export async function runMigrations(log: (msg: string) => void = console.log): Promise<void> {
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
  const dir = path.join(config.dbDir, 'migrations');
  const files = (await readdir(dir)).filter((f) => f.endsWith('.sql')).sort();

  for (const file of files) {
    if (applied.has(file)) {
      log(`skip   ${file}`);
      continue;
    }
    const body = await readFile(path.join(dir, file), 'utf8');
    const tx = new sql.Transaction(pool);
    await tx.begin();
    try {
      await new sql.Request(tx).batch(body);
      await new sql.Request(tx)
        .input('name', sql.NVarChar(200), file)
        .query('INSERT INTO schema_migrations (name) VALUES (@name)');
      await tx.commit();
      log(`apply  ${file}`);
    } catch (err) {
      await tx.rollback();
      throw err;
    }
  }
}

// Loads the starter word list, but only into an empty dictionary.
export async function seedIfEmpty(log: (msg: string) => void = console.log): Promise<void> {
  const pool = await getPool();
  const existing = await pool.request().query<{ n: number }>('SELECT COUNT(*) AS n FROM entries');
  if (existing.recordset[0].n > 0) {
    log('entries table is not empty, skipping seed');
    return;
  }
  const words: NewWord[] = JSON.parse(await readFile(path.join(config.dbDir, 'seed', 'words.json'), 'utf8'));
  for (const w of words) await addWord(w);
  log(`seeded ${words.length} words`);
}
