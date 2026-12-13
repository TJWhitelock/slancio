import { describe, expect, it } from 'vitest';
import { shortHm, words } from '../../src/app/lib/words.ts';
import { KINDS } from '../../src/shared/model/defaults.ts';

describe('copy: numbers as words in sentences', () => {
  it('writes nought to nine as words and keeps figures from 10', () => {
    expect([0, 1, 3, 9, 10, 26, 2.5, -1].map(words)).toEqual(['zero', 'one', 'three', 'nine', '10', '26', '2.5', '-1']);
  });
  it('writes minutes for a narrow tile with the minutes padded (G review r1a #8)', () => {
    expect([40, 60, 65, 75, 125, 0, 59.6].map(shortHm)).toEqual([
      '40',
      '1 h',
      '1 h 05',
      '1 h 15',
      '2 h 05',
      '0',
      '1 h',
    ]);
  });
  it('calls a reminder-only item a Note (review 2.5)', () => {
    expect(KINDS.note).toBe('Note');
  });
});
