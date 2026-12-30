// Batch F2, set-up answers (fine-comb audit, 30 Dec): H5, what you have at home is asked when Home is picked and never
// taken to be Nothing. Made-up people only; the clock is pinned.
import { fileURLToPath } from 'node:url';
import { createElement, type FunctionComponent } from 'react';
import { renderToStaticMarkup } from 'react-dom/server';
import { describe, expect, it } from 'vitest';
import * as F from '../../src/app/lib/flow.ts';
import { both, firstRun, freshEach } from './helpers.ts';

freshEach();

/** A set-up page as drawn for these answers, its text only. */
async function pageText(d: F.ExDraft, key: F.ExPage): Promise<string> {
  F.keepDraft('exercise', d);
  F.goPage('exercise', key);
  const { SetupFlow } = (await import(
    /* @vite-ignore */ fileURLToPath(new URL('../../src/app/views/setup/Flow.tsx', import.meta.url))
  )) as { SetupFlow: FunctionComponent<{ view: string }> };
  return renderToStaticMarkup(createElement(SetupFlow, { view: 'exercise' }))
    .replace(/<[^>]+>/g, ' ')
    .replace(/\s+/g, ' ');
}
/** Weight training at home, some lifting, general fitness: nothing said yet about the kit. */
const atHome = (o: Partial<F.ExDraft> = {}): F.ExDraft =>
  both({ cardio: 'no', cardioActs: [], place: 'home', kit: null, ...o });

describe('H5: what you have at home', () => {
  it('Your training asks it under Where once Home is picked, and not for the gym', async () => {
    firstRun();
    const home = await pageText(atHome(), 'ex-training');
    expect(home).toContain('What you have at home');
    for (const row of ['Nothing', 'Resistance bands', 'Pull-up bar', 'Dumbbells', 'Kettlebell', 'Bench'])
      expect(home).toContain(row);
    expect(home.indexOf('Where')).toBeLessThan(home.indexOf('What you have at home'));
    expect(home.indexOf('What you have at home')).toBeLessThan(home.indexOf('Lifting so far'));
    expect(await pageText(atHome({ place: 'gym' }), 'ex-training')).not.toContain('What you have at home');
  });
  it('nothing is picked to start with, and Next asks for it until it is answered', () => {
    expect(F.exGaps('ex-training', atHome()).map((g) => [g.q, g.label, g.problem])).toEqual([
      ['kit', 'What you have at home', 'Choose what you have at home'],
    ]);
    expect(F.exGaps('ex-training', atHome({ kit: [] }))).toEqual([]);
    expect(F.exGaps('ex-training', atHome({ kit: ['dumbbells', 'bar'] }))).toEqual([]);
    expect(F.exGaps('ex-training', atHome({ place: 'gym' }))).toEqual([]);
    expect(F.problemOf('exercise', atHome())).toBe('Choose what you have at home');
  });
  it('never taken to be Nothing: unanswered stays unanswered when the answers are filled in', () => {
    expect(F.fillExercise(atHome()).kit).toBeNull();
    expect(F.fillExercise(atHome({ kit: [] })).kit).toEqual([]);
  });
  it('the kit as answered is what is saved, and what Settings opens with', () => {
    firstRun();
    expect(F.saveArea('exercise', atHome({ kit: ['dumbbells', 'bar'], dbMax: 12.5 }))).toBeNull();
    const d = F.draftOf('exercise');
    expect(d.kit).toEqual(['dumbbells', 'bar']);
    expect(d.dbMax).toBe(12.5);
  });
  it('a change of kit chooses the split again, as a change of place does; the heaviest dumbbell only with Dumbbells', () => {
    const d = atHome({ kit: [], split: 'fb3', splitPick: 'fb3', dbMax: null }),
      out = F.setKit(d, ['dumbbells'], 10);
    expect([out.kit, out.split, out.splitPick, out.dbMax]).toEqual([['dumbbells'], null, null, 10]);
    expect(F.setKit(d, ['bar'], 10).dbMax).toBeNull();
  });
});

/** Rides on the days the audit's (d) could train: Tuesday, Wednesday and Thursday, 2 a week of 30 min. */
const rider = (o: Partial<F.ExDraft> = {}): F.ExDraft =>
  both({
    gym: false,
    avail: [2, 3, 4],
    cardioActs: ['cycle'],
    cardioLong: null,
    ...o,
  });

describe('M3: "A longer one on" offers the days you could train', () => {
  it('None, then the days you could train, Monday first; no Saturday or Sunday unless they are among them', () => {
    expect(F.longOptions(rider()).map((x) => x.l)).toEqual(['None', 'Tue', 'Wed', 'Thu']);
    expect(F.longOptions(rider({ avail: [0, 6, 1, 3] })).map((x) => x.v)).toEqual(['none', 1, 3, 6, 0]);
  });
  it('a set session’s day is not offered (no two sessions on its day)', () => {
    const d = rider({
      avail: [2, 3, 4, 6],
      cardioSet: 'yes',
      cardioList: [{ id: 'c1', day: 6, act: 'other', type: 'easy', name: 'Football' }],
    });
    expect(F.longOptions(d).map((x) => x.l)).toEqual(['None', 'Tue', 'Wed', 'Thu']);
  });
  it('a day picked that is no longer offered still shows, so the line under it can say why', () => {
    expect(F.longOptions(rider({ cardioLong: 6 })).map((x) => x.l)).toEqual(['None', 'Tue', 'Wed', 'Thu', 'Sat']);
  });
  it('the Cardio page draws them: Tue, Wed and Thu, and the day picked is the one the week has its long ride on', async () => {
    firstRun();
    const text = await pageText(rider(), 'ex-cardio'),
      after = text.slice(text.indexOf('A longer one on'));
    expect(after).toMatch(/^A longer one on None Tue Wed Thu /);
    expect(after).not.toMatch(/^A longer one on [^.]*\b(Sat|Sun)\b/);
    const w = F.previewWeek(rider({ cardioLong: 3 }), '2026-12-28');
    expect(w.days.find((x) => x.items.some((i) => /^Long /.test(i.line)))?.day).toBe(3);
    expect(w.notes.join(' ')).not.toMatch(/isn’t a day you could train/);
  });
});
