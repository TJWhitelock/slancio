// Set-up audit, 1 Jan (batch A, from batch B), M2 on the Cardio pages: the "N left" line under Next said "3 left" while
// four fields were empty ("Cardio sessions a week" only joined the list once days were ticked), and used names not on
// the page. It counts every empty field now, by the names the page shows; Next still says the days first.
import { describe, expect, it } from 'vitest';
import * as F from '../../src/app/lib/flow.ts';
import { leftLine } from '../../src/app/lib/pages.ts';
import { both, freshEach } from '../setupd/helpers.ts';

freshEach();
const runner = (o: Partial<F.ExDraft> = {}) =>
  both({
    gym: false,
    cardioActs: ['run'],
    cardioPerAct: {},
    cardioAvail: [],
    cardioPer: null,
    cardioMins: null,
    cardioLong: null,
    ...o,
  });

describe('M2: "N left" on Your cardio week and the Cardio page', () => {
  it('nothing answered on Your cardio week: the days first, and the count among what is left', () => {
    const g = F.exGaps('ex-cardio-week', runner());
    expect(g[0]?.label).toBe('Days you could do cardio');
    expect(leftLine(g)).toMatch(/^\d left: Days you could do cardio, Cardio sessions a week, Each one lasts about/);
    expect(leftLine(g)?.startsWith(`${new Set(g.map((x) => x.label)).size} left`)).toBe(true);
  });
  it('the Cardio page names each question as it is written there', () => {
    const d = runner({ cardioExp: { run: { hist: 'lots', now: null, brk: null, today: null } } });
    expect(F.exGaps('ex-cardio', d).map((x) => x.label)).toEqual([
      'Running at the moment?',
      'How long can you run today, at a pace where you could chat?',
    ]);
    const brk = runner({ cardioExp: { run: { hist: 'lots', now: 'break', brk: null, today: '30' } } });
    expect(F.exGaps('ex-cardio', brk).map((x) => x.label)).toEqual(['When did you stop?']);
  });
  it('set sessions are named as on the page', () => {
    const d = F.likeClass(runner({ cardioAvail: [1, 3, 5], cardioPer: 2, cardioMins: 30, cardioLong: 'none' }), true);
    expect(F.exGaps('ex-cardio-week', d).map((x) => x.label)).toContain('Anything on a fixed day?');
  });
});
