// Loads a small starter word list so the app has something to search.
// The full dictionary arrives later through the CSV import pipeline (Lesson 7).
import { readFile } from 'node:fs/promises';
import path from 'node:path';
import { getPool } from '../db.js';
import { addWord, type NewWord } from '../services/dictionary.js';

const file = path.resolve(import.meta.dirname, '../../../db/seed/words.json');
const words: NewWord[] = JSON.parse(await readFile(file, 'utf8'));

const pool = await getPool();
const existing = await pool.request().query<{ n: number }>('SELECT COUNT(*) AS n FROM entries');
if (existing.recordset[0].n > 0) {
  console.log('entries table is not empty, skipping seed');
} else {
  for (const w of words) await addWord(w);
  console.log(`seeded ${words.length} words`);
}
await pool.close();
