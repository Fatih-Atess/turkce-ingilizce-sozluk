import { getPool, sql } from '../db.js';
import type { AuthUser } from '../auth.js';

// Creates the user row the first time we see them, updates the name later.
// MERGE = "insert or update" in one statement.
export async function upsertUser(user: AuthUser): Promise<void> {
  const pool = await getPool();
  await pool
    .request()
    .input('oid', sql.UniqueIdentifier, user.oid)
    .input('name', sql.NVarChar(200), user.name)
    .query(`
      MERGE users AS target
      USING (SELECT @oid AS oid, @name AS display_name) AS src
      ON target.oid = src.oid
      WHEN MATCHED THEN UPDATE SET display_name = src.display_name
      WHEN NOT MATCHED THEN INSERT (oid, display_name) VALUES (src.oid, src.display_name);`);
}

export interface Favorite {
  id: number;
  lang: 'tr' | 'en';
  headword: string;
  partOfSpeech: string | null;
  translations: string | null;
  addedAt: string;
}

export async function listFavorites(oid: string): Promise<Favorite[]> {
  const pool = await getPool();
  const result = await pool
    .request()
    .input('oid', sql.UniqueIdentifier, oid)
    .query<Favorite>(`
      SELECT e.id, e.lang, e.headword, e.part_of_speech AS partOfSpeech,
             STRING_AGG(t.text, ', ') AS translations, f.created_at AS addedAt
      FROM favorites f
      JOIN entries e ON e.id = f.entry_id
      LEFT JOIN translations t ON t.entry_id = e.id
      WHERE f.user_oid = @oid
      GROUP BY e.id, e.lang, e.headword, e.part_of_speech, f.created_at
      ORDER BY f.created_at DESC;`);
  return result.recordset;
}

// Returns false if the word does not exist. Adding twice is harmless.
export async function addFavorite(oid: string, entryId: number): Promise<boolean> {
  const pool = await getPool();
  const result = await pool
    .request()
    .input('oid', sql.UniqueIdentifier, oid)
    .input('entryId', sql.Int, entryId)
    .query<{ found: number }>(`
      IF NOT EXISTS (SELECT 1 FROM entries WHERE id = @entryId)
        SELECT 0 AS found;
      ELSE
      BEGIN
        IF NOT EXISTS (SELECT 1 FROM favorites WHERE user_oid = @oid AND entry_id = @entryId)
          INSERT INTO favorites (user_oid, entry_id) VALUES (@oid, @entryId);
        SELECT 1 AS found;
      END`);
  return result.recordset[0].found === 1;
}

export async function removeFavorite(oid: string, entryId: number): Promise<void> {
  const pool = await getPool();
  await pool
    .request()
    .input('oid', sql.UniqueIdentifier, oid)
    .input('entryId', sql.Int, entryId)
    .query('DELETE FROM favorites WHERE user_oid = @oid AND entry_id = @entryId;');
}
