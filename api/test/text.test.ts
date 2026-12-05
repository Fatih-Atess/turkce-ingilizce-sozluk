import { describe, expect, it } from 'vitest';
import { escapeLike, normalize } from '../src/text.js';

describe('normalize', () => {
  it('removes Turkish letters', () => {
    expect(normalize('Soğan')).toBe('sogan');
    expect(normalize('ŞEHİR')).toBe('sehir');
    expect(normalize('çalışmak')).toBe('calismak');
    expect(normalize('Öğrenci')).toBe('ogrenci');
  });

  it('handles dotted and dotless i in both cases', () => {
    expect(normalize('IŞIK')).toBe('isik');
    expect(normalize('ışık')).toBe('isik');
    expect(normalize('İstanbul')).toBe('istanbul');
  });

  it('works for English words too', () => {
    expect(normalize('  Island ')).toBe('island');
  });
});

describe('escapeLike', () => {
  it('escapes SQL LIKE wildcards', () => {
    expect(escapeLike('50%_off[')).toBe('50[%][_]off[[]');
  });
});
