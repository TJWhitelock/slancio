// Today as a day plan (option A, 16 Dec): "Finish work" goes in at the work's end time, or last for work that ends
// after midnight. Made-up plan only.
import { describe, expect, it } from 'vitest';
import { withFinishWork } from '../../src/app/lib/dayplan.ts';
import { WORK_ID } from '../../src/shared/model/work.ts';
import type { Item } from '../../src/app/lib/today.ts';

const mark = (id: string, s: string, e: string, label: string): Item =>
  ({ k: 'marker', t: s, label, b: { id, s, e, label, kind: 'note' } }) as Item;
const names = (xs: Item[]): string[] => xs.map((x) => (x.k === 'marker' ? `${x.t} ${x.label}` : x.k));

describe('Finish work', () => {
  it('goes in at the end time, before the first row after it', () => {
    const out = withFinishWork([
      mark('a', '07:00', '', 'Wake up'),
      mark(WORK_ID, '09:00', '17:30', 'Work'),
      mark('b', '12:00', '', 'Lunch break'),
      mark('c', '19:30', '', 'Gym'),
    ]);
    expect(names(out)).toEqual(['07:00 Wake up', '09:00 Work', '12:00 Lunch break', '17:30 Finish work', '19:30 Gym']);
  });
  it('goes last, as the next day, for work that ends after midnight; work with no end has none', () => {
    const out = withFinishWork([mark('a', '07:00', '', 'Wake up'), mark(WORK_ID, '22:00', '06:00', 'Work')]);
    expect(names(out)).toEqual(['07:00 Wake up', '22:00 Work', '06:00 next day']);
    const open = [mark(WORK_ID, '09:00', '', 'Work')];
    expect(withFinishWork(open)).toBe(open);
  });
});
