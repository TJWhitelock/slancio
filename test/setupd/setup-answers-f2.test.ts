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
