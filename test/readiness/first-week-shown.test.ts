// G3a (31 Dec, fine-comb M1): in a first week that starts mid-week, every page shows that week's targets as the score
// counts them (the share for the days from the start): Exercise, You, Week review, Plan week, a finished workout and
// the review card. Any other week shows the whole week's. Made-up data only; the clock is pinned.
import { fileURLToPath } from 'node:url';
import { createElement, type FunctionComponent } from 'react';
import { renderToStaticMarkup } from 'react-dom/server';
import { afterEach, beforeAll, beforeEach, describe, expect, it, vi } from 'vitest';
import { firstWeekStats, firstWeekTargets, weekScore, weekStats } from '../../src/app/lib/dated.ts';
import { review, weekChoices } from '../../src/app/lib/week.ts';
import { cfg } from '../../src/app/lib/docs.ts';
import { setUi } from '../../src/app/lib/ui.ts';
import { addD } from '../../src/shared/model/dates.ts';
import type { Block, Day } from '../../src/shared/model/types.ts';
import { useDocs } from '../fixtures.ts';

const docs = useDocs;
const TUE = '2027-01-05',
  THU = '2027-01-07', // the plan's start
  FRI = '2027-01-08',
  SAT = '2027-01-09',
  SUN = '2027-01-10',
  NEXT = '2027-01-11';
const MON = addD(TUE, -1);

type Screen = FunctionComponent<Record<string, unknown>>;
const S: Record<string, Screen> = {};
beforeAll(async () => {
  const load = async (file: string, name: string): Promise<void> => {
    const m = (await import(
      /* @vite-ignore */ fileURLToPath(new URL(`../../src/app/${file}`, import.meta.url))
    )) as Record<string, Screen>;
    S[name] = m[name] as Screen;
  };
  await load('views/You.tsx', 'YouTab');
  await load('views/train/Home.tsx', 'Train');
  await load('views/Week.tsx', 'Week');
  await load('views/PlanWeek.tsx', 'PlanWeekPage');
  await load('components/ActivityCard.tsx', 'ActivityCard');
});
/** A screen's words, its tags taken out. */
const words = (name: string, props: Record<string, unknown> = {}): string =>
  renderToStaticMarkup(createElement(S[name] as Screen, props))
    .replace(/<[^>]+>/g, ' ')
    .replace(/\s+/g, ' ');
const at = (d: string): void => {
  vi.setSystemTime(new Date(`${d}T20:00:00`));
};
beforeEach(() => {
  vi.useFakeTimers({ toFake: ['Date'] });
  at(SAT);
});
afterEach(() => vi.useRealTimers());

const gym: Block = { id: 'g', s: '18:30', e: '19:30', label: 'Gym session', kind: 'gym' };
const study: Block = { id: 's', s: '20:00', e: '21:00', label: 'Study', kind: 'study' };
/** Weights Tue/Thu/Sat and 7 h of study a week from Thursday 7 Jan, with activity minutes; Thursday's and Saturday's
 *  workouts done and 1 h 30 of study logged. */
function usePlan(days: Record<string, Day> = {}): void {
  docs(
    {
      [THU]: { gym: { choice: 'lowerA', done: true, sets: {} }, t: { s: { k: 'study', m: 60, l: 'Study' } } } as Day,
      [SAT]: { gym: { choice: 'upper', done: true, sets: {} }, t: { s: { k: 'study', m: 30, l: 'Study' } } } as Day,
      ...days,
    },
    (c) => {
      c.settings.start = THU;
      c.settings.lifts = 3;
      c.settings.pilates = 0;
      c.settings.studyMin = 7;
      c.settings.brisk = 150;
      c.settings.track = { ...c.settings.track, train: true, study: true, habits: false, food: 'off' };
      for (let d = 0; d < 7; d++) c.schedule[d] = [2, 4, 6].includes(d) ? [{ ...gym }, { ...study }] : [{ ...study }];
    },
  );
  setUi({ date: SAT, tab: 'gym', week: SAT, sheet: null });
}

describe('the first week’s targets, one set everywhere', () => {
  it('the figures: two workouts of the share, 4 h of the 7 h study, the share of the activity minutes', () => {
    usePlan();
    const st = firstWeekStats(weekStats(SAT));
    expect(st.liftTarget).toBe(2);
    expect(Math.round(st.studyTarget * 60)).toBe(240);
    expect(st.briskTarget).toBe(86);
    // The same figures the score counts.
    const parts = weekScore(SAT, SAT)?.parts ?? [];
    expect(parts.find((x) => x.k === 'lifts')?.of).toBe(st.liftTarget);
    expect(parts.find((x) => x.k === 'study')?.of).toBe(240);
    expect(firstWeekTargets(SAT).map((x) => [x.k, x.of])).toEqual(parts.map((x) => [x.k, x.of]));
  });
  it('Exercise: Lifts 1 of 2 on Friday, and Activity minutes out of the share', () => {
    usePlan({ [SAT]: {} });
    at(FRI);
    setUi({ date: FRI });
    const w = words('Train');
    expect(w).toMatch(/Lifts 1 of 2/);
    expect(w).not.toContain('of 3');
    expect(words('ActivityCard', { d: FRI })).toContain('of 86 this week');
  });
  it('a finished workout: 2 of 2 lifts this week', () => {
    usePlan();
    expect(words('Train')).toContain('2 of 2 lifts this week');
  });
  it('You: Workouts 2 of 2 and Study out of 4 h', () => {
    usePlan();
    setUi({ tab: 'you' });
    const w = words('YouTab');
    expect(w).toMatch(/Workouts 2 of 2/);
    expect(w).toMatch(/Study 1 h 30 of 4 h/);
  });
  it('You: protein days out of the days from the start, as Week review counts them', () => {
    usePlan();
    cfg().settings.track.food = 'mfp';
    cfg().settings.protein = 120;
    setUi({ tab: 'you' });
    expect(words('YouTab')).toMatch(/Protein 0 of 4 days on target/);
    expect(firstWeekTargets(SAT).find((x) => x.k === 'protein')?.of).toBe(4);
  });
  it('Week review: Workouts 2 of 2 and Study 1 h 30 of 4 h, beside the score they make', () => {
    usePlan();
    const w = words('Week');
    expect(w).toMatch(/Workouts 2 of 2/);
    expect(w).toMatch(/Study 1 h 30 of 4 h/);
    expect(w).not.toMatch(/of 7 h/);
  });
  it('Plan week: Normal and Busy say the first week’s figures', () => {
    usePlan();
    const [normal, busy] = weekChoices(SAT);
    expect(normal?.meta).toBe('2 workouts · 4 h study');
    // Busy takes one off the first week's two workouts, as it does a whole week's (31 Dec loose ends, item 2).
    expect(busy?.meta).toBe('1 workout · 2 h study');
  });
  it('the review card’s win agrees with the pages', () => {
    usePlan();
    at(NEXT);
    const r = review(NEXT, 9);
    expect(r?.ws).toBe(MON);
    expect(r?.win).toBe('Both workouts done.');
    setUi({ week: SUN });
    expect(words('Week')).toMatch(/Workouts 2 of 2/);
  });
  it('the next week shows the whole week’s targets', () => {
    usePlan();
    at(addD(NEXT, 2));
    setUi({ date: addD(NEXT, 2), week: NEXT, tab: 'gym' });
    expect(firstWeekStats(weekStats(NEXT)).liftTarget).toBe(3);
    expect(words('Train')).toMatch(/Lifts .*0 of 3/);
    expect(words('Week')).toMatch(/Study 0 min of 7 h/);
    expect(weekChoices(NEXT)[0]?.meta).toBe('3 workouts · 7 h study');
  });
});
