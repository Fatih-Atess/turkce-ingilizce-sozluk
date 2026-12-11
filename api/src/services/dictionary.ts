// Service layer: the "business logic" and SQL. It knows nothing about HTTP,
// so the same functions can be reused by routes, scripts and tests.
import { getPool, sql } from '../db.js';
import { escapeLike, normalize } from '../text.js';

export type Lang = 'tr' | 'en';

export interface SearchResult {
  id: number;
  headword: string;
  partOfSpeech: string | null;
  translations: string;
}

export async function searchWords(query: string, lang: Lang, limit = 20): Promise<SearchResult[]> {
  const key = normalize(query);
  if (!key) return [];

  const pool = await getPool();
  // @lang, @prefix, @limit are PARAMETERS: the driver sends them separately
  // from the SQL text, so user input can never change the query (no SQL injection).
  const result = await pool
    .request()
    .input('lang', sql.Char(2), lang)
    .input('prefix', sql.NVarChar(200), escapeLike(key) + '%')
    .input('limit', sql.Int, limit)
    .query<SearchResult>(`
      SELECT TOP (@limit)
             e.id, e.headword, e.part_of_speech AS partOfSpeech,
             STRING_AGG(t.text, ', ') AS translations
      FROM entries e
      LEFT JOIN translations t ON t.entry_id = e.id
      WHERE e.lang = @lang AND e.headword_norm LIKE @prefix
      GROUP BY e.id, e.headword, e.part_of_speech, e.headword_norm
      ORDER BY LEN(e.headword_norm), e.headword_norm;`);
  return result.recordset;
}

export interface EntryDetail {
  id: number;
  lang: Lang;
  headword: string;
  partOfSpeech: string | null;
  translations: { text: string; example: string | null }[];
}

export async function getEntry(id: number): Promise<EntryDetail | null> {
  const pool = await getPool();
  const entry = await pool
    .request()
    .input('id', sql.Int, id)
    .query(`SELECT id, lang, headword, part_of_speech AS partOfSpeech FROM entries WHERE id = @id;`);
  if (entry.recordset.length === 0) return null;

  const tr = await pool
    .request()
    .input('id', sql.Int, id)
    .query(`SELECT text, example FROM translations WHERE entry_id = @id ORDER BY id;`);
  return { ...entry.recordset[0], translations: tr.recordset };
}

export interface NewWord {
  lang: Lang;
  headword: string;
  partOfSpeech?: string | null;
  translations: { text: string; example?: string | null }[];
}

// Inserts a word with its translations inside one TRANSACTION: either all
// rows are saved or none are. Reused later by the CSV import (Lesson 7).
export async function addWord(word: NewWord): Promise<number> {
  const pool = await getPool();
  const tx = new sql.Transaction(pool);
  await tx.begin();
  try {
    const inserted = await new sql.Request(tx)
      .input('lang', sql.Char(2), word.lang)
      .input('headword', sql.NVarChar(200), word.headword.trim())
      .input('norm', sql.NVarChar(200), normalize(word.headword))
      .input('pos', sql.NVarChar(30), word.partOfSpeech ?? null)
      .query<{ id: number }>(`
        INSERT INTO entries (lang, headword, headword_norm, part_of_speech)
        OUTPUT INSERTED.id
        VALUES (@lang, @headword, @norm, @pos);`);
    const entryId = inserted.recordset[0].id;

    for (const t of word.translations) {
      await new sql.Request(tx)
        .input('entryId', sql.Int, entryId)
        .input('text', sql.NVarChar(300), t.text.trim())
        .input('example', sql.NVarChar(500), t.example ?? null)
        .query(`INSERT INTO translations (entry_id, text, example) VALUES (@entryId, @text, @example);`);
    }
    await tx.commit();
    return entryId;
  } catch (err) {
    await tx.rollback();
    throw err;
  }
}

// True if the same word (same language, spelling and part of speech) exists.
// Used by the import so that uploading a file twice adds nothing twice.
export async function wordExists(word: NewWord): Promise<boolean> {
  const pool = await getPool();
  const result = await pool
    .request()
    .input('lang', sql.Char(2), word.lang)
    .input('norm', sql.NVarChar(200), normalize(word.headword))
    .input('pos', sql.NVarChar(30), word.partOfSpeech ?? null)
    .query<{ n: number }>(`
      SELECT COUNT(*) AS n FROM entries
      WHERE lang = @lang AND headword_norm = @norm
        AND (part_of_speech = @pos OR (part_of_speech IS NULL AND @pos IS NULL));`);
  return result.recordset[0].n > 0;
}
