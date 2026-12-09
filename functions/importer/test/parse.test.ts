import { describe, expect, it } from 'vitest';
import { MAX_ROWS, parseWordList } from '../src/parse.js';

const header = 'lang,headword,part_of_speech,translation,example\n';

describe('parseWordList', () => {
  it('reads valid rows', () => {
    const { words, errors } = parseWordList(header + 'tr,kalem,noun,pen,Kalemim nerede?\nen,water,noun,su,\n');
    expect(errors).toEqual([]);
    expect(words).toEqual([
      { lang: 'tr', headword: 'kalem', partOfSpeech: 'noun', translations: [{ text: 'pen', example: 'Kalemim nerede?' }] },
      { lang: 'en', headword: 'water', partOfSpeech: 'noun', translations: [{ text: 'su', example: null }] },
    ]);
  });

  it('merges several translations of the same word', () => {
    const { words } = parseWordList(header + 'tr,yüz,noun,face,\ntr,Yüz,noun,surface,\n');
    expect(words).toHaveLength(1);
    expect(words[0].translations.map((t) => t.text)).toEqual(['face', 'surface']);
  });

  it('reports bad rows with their line numbers and keeps the good ones', () => {
    const { words, errors } = parseWordList(header + 'de,haus,noun,house,\ntr,,noun,x,\ntr,ev,noun,house,\n');
    expect(words.map((w) => w.headword)).toEqual(['ev']);
    expect(errors.map((e) => e.line)).toEqual([2, 3]);
  });

  it('handles the BOM that Excel adds to UTF-8 files', () => {
    const { words } = parseWordList('﻿' + header + 'tr,şeker,noun,sugar,\n');
    expect(words[0].headword).toBe('şeker');
  });

  it('rejects files with too many rows', () => {
    const rows = 'tr,a,noun,b,\n'.repeat(MAX_ROWS + 1);
    expect(parseWordList(header + rows).errors[0].message).toMatch(/Too many rows/);
  });
});
