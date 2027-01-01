// Your week (batch D; Tom's review, 28 Dec, item 12): one line on why the days fall where they do, from the rules, said
// only when it holds for that week. Made-up people only.
import { describe, expect, it } from 'vitest';
import * as F from '../../src/app/lib/flow.ts';
import { both, freshEach } from './helpers.ts';

freshEach();

describe('Your week: why the days fall where they do (item 12)', () => {
  it('weights and cardio apart, and no legs the day before the long session: said when it holds', () => {
    // Two workouts, so the legs days keep clear of Saturday's long ride on both sides.
    const w = F.previewWeek(
      both({ cardioActs: ['cycle'], cardioRun: null, cardioRunFor: null, cardioLong: 6, lifts: 2 }),
    );
    expect(w.why).toBe('Weights and cardio on different days. No legs the day before your long session.');
  });
  it('cardio on a weights day: that part isn’t said', () => {
    const w = F.previewWeek(
      both({
        liftAvail: [1, 3, 5],
        cardioAvail: [1, 3, 5],
        cardioActs: ['cycle'],
        cardioRun: null,
        cardioRunFor: null,
        cardioPer: 2,
        cardioLong: 'none',
      }),
    );
    expect(w.days.some((d) => d.kind === 'both')).toBe(true);
    expect(w.why).not.toContain('different days');
  });
  it('no long or hard session: nothing about legs', () => {
    const w = F.previewWeek(
      both({ cardioActs: ['cycle'], cardioRun: null, cardioRunFor: null, cardioPer: 2, cardioLong: 'none' }),
    );
    expect(w.why).not.toContain('legs');
  });
  it('nothing holds: no line', () => {
    const w = F.previewWeek(both({ cardio: 'no', cardioActs: [], cardioPer: null }));
    expect(w.why).toBe('');
  });
});
