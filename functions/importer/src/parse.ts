// Pure function: CSV text in, validated words + error list out. No AWS, no
// network, so it is easy to test (see test/parse.test.ts).
//
// Expected columns (header row required):
//   lang,headword,part_of_speech,translation,example
//   tr,elma,noun,apple,Bir elma ye.
//   tr,elma,noun,apple tree,          <- same word again = extra translation
import { parse } from 'csv-parse/sync';

export const MAX_ROWS = 5000;

export interface Word {
  lang: 'tr' | 'en';
  headword: string;
  partOfSpeech: string | null;
  translations: { text: string; example: string | null }[];
}

export interface RowError {
  line: number; // line number in the file, so a person can find it
  message: string;
}

export interface ParseResult {
  words: Word[];
  errors: RowError[];
}

export function parseWordList(csv: string): ParseResult {
  let rows: Record<string, string>[];
  try {
    rows = parse(csv.replace(/^﻿/, ''), {
      // strip Excel's BOM marker
      columns: (header: string[]) => header.map((h) => h.trim().toLowerCase()),
      skip_empty_lines: true,
      trim: true,
      relax_column_count: true,
    });
  } catch (err) {
    return { words: [], errors: [{ line: 0, message: `Not a valid CSV file: ${(err as Error).message}` }] };
  }

  if (rows.length > MAX_ROWS) {
    return { words: [], errors: [{ line: 0, message: `Too many rows (${rows.length}); the limit is ${MAX_ROWS}` }] };
  }

  const errors: RowError[] = [];
  // Group rows of the same word, so several translations become one entry
  const byWord = new Map<string, Word>();

  rows.forEach((row, i) => {
    const line = i + 2; // +1 for the header, +1 because people count from 1
    const lang = (row.lang ?? '').toLowerCase();
    const headword = row.headword ?? '';
    const translation = row.translation ?? '';
    const pos = row.part_of_speech || null;
    const example = row.example || null;

    if (lang !== 'tr' && lang !== 'en') return errors.push({ line, message: `lang must be "tr" or "en", got "${lang}"` });
    if (!headword || headword.length > 200) return errors.push({ line, message: 'headword is empty or longer than 200 characters' });
    if (!translation || translation.length > 300) return errors.push({ line, message: 'translation is empty or longer than 300 characters' });
    if (pos && pos.length > 30) return errors.push({ line, message: 'part_of_speech is longer than 30 characters' });
    if (example && example.length > 500) return errors.push({ line, message: 'example is longer than 500 characters' });

    const key = `${lang}|${headword.toLocaleLowerCase('tr-TR')}|${pos ?? ''}`;
    const word = byWord.get(key) ?? { lang, headword, partOfSpeech: pos, translations: [] };
    word.translations.push({ text: translation, example });
    byWord.set(key, word);
  });

  return { words: [...byWord.values()], errors };
}
