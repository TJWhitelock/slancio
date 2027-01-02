// Set-up audit, 1 Jan (batch A), W14 and M8: more runs than the days picked can space out were accepted on the cardio
// page, then "One run left out" two pages later. The count now stops at what the days fit, said on the spot; and no
// count goes past the days. Made-up people only.
import { describe, expect, it } from 'vitest';
import * as F from '../../src/app/lib/flow.ts';
import { both, freshEach } from '../setupd/helpers.ts';
import { runExp } from '../runexp.ts';

freshEach();
const runner = (ans: '5' | '20' | '30', days: number[], rf: '3to12' | '1y' | null = null) =>
  both({
    gym: false,
    cardioActs: ['run'],
    cardioPerAct: {},
    cardioPer: 3,
    cardioAvail: days,
    cardioExp: { run: runExp(ans, rf) },
  });

describe('W14: runs the days picked can space out', () => {
  it('a new runner on Tuesday, Saturday and Sunday: 2 fit (a day between runs), said under the count', () => {
    const d = runner('5', [2, 6, 0]);
    expect(F.cardioMax(d)).toBe(2);
    expect(F.cardioPerOf(d)).toBe(2);
    expect(F.cardioCapLine(d)).toBe(
      'Up to 2: runs need a day between them while you build up, and Saturday and Sunday are together. Pick another day for more.',
    );
  });
  it('a new runner on Monday, Wednesday and Friday: all 3 fit', () => {
    expect(F.cardioMax(runner('5', [1, 3, 5]))).toBe(3);
  });
  it('a regular runner on Friday, Saturday and Sunday: 2 (never three run days in a row yet)', () => {
    const d = runner('30', [5, 6, 0], '3to12');
    expect(F.cardioMax(d)).toBe(2);
    expect(F.cardioCapLine(d)).toBe(
      'Up to 2: no three run days in a row yet, and Friday to Sunday are in a row. Pick another day for more.',
    );
  });
  it('an experienced runner on Friday, Saturday and Sunday: no cap from spacing', () => {
    expect(F.cardioMax(runner('30', [5, 6, 0], '1y'))).toBe(3);
  });
});
