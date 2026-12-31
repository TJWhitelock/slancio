// The cardio week's day notes beyond Your week (31 Dec loose ends, item 5; Tom: Train on the day and Exercise › Cardio
// plan, Today unchanged). G5's notes, "Easy run, not intervals: legs on Wednesday." and "… left out: no day free.",
// come from one place (cardioNotes) for Your week's preview, the Cardio plan's This week and Train on the day; the
// saved plan's week carries what they are made from. Made-up people only; the clock is pinned.
import { fileURLToPath } from 'node:url';
import { createElement, type FunctionComponent } from 'react';
import { renderToStaticMarkup } from 'react-dom/server';
import { beforeAll, describe, expect, it } from 'vitest';
import * as A from '../../src/app/lib/actions.ts';
import { cfg } from '../../src/app/lib/docs.ts';
import { cardioWeekOf } from '../../src/app/lib/exercise.ts';
import * as F from '../../src/app/lib/flow.ts';
import { setUi } from '../../src/app/lib/ui.ts';
import {
  type CardioPlan,
  type CardioSession,
  cardioNotes,
  defaultCardio,
  type LegsDay,
  weekPlan,
} from '../../src/shared/model/cardio.ts';
import { addD } from '../../src/shared/model/dates.ts';
import { exerciseOf } from '../../src/shared/model/exerciseplan.ts';
import { MON } from '../fixtures.ts';
import { both, firstRun, freshEach } from '../setupd/helpers.ts';

freshEach();

const T = '2026-12-28'; // a Monday, the clock's day
type Screen = FunctionComponent<Record<string, unknown>>;
const S: Record<string, Screen> = {};
beforeAll(async () => {
  const load = async (file: string, name: string): Promise<void> => {
    const m = (await import(
      /* @vite-ignore */ fileURLToPath(new URL(`../../src/app/${file}`, import.meta.url))
    )) as Record<string, Screen>;
    S[name] = m[name] as Screen;
  };
  await load('views/train/Home.tsx', 'Train');
  await load('views/train/Cardio.tsx', 'CardioPlanPage');
  await load('views/Today.tsx', 'Today');
});
/** A screen's words, its tags taken out. */
const words = (name: string): string =>
  renderToStaticMarkup(createElement(S[name] as Screen))
    .replace(/<[^>]+>/g, ' ')
    .replace(/\s+/g, ' ');

const EASY = 'Easy run, not intervals: legs on Wednesday.';
/** Weights on Monday, Wednesday and Friday (full body, legs each time); runs 3 a week on Wednesday and the weekend, the
 *  longer one on Sunday: Wednesday's run shares a legs day, so the hard one is an easy run (split-days frame 4). */
const sharer = (): F.ExDraft =>
  both({
    liftAvail: [1, 3, 5],
    cardioAvail: [3, 6, 0],
    liftMins: 45,
    cardioActs: ['run'],
    cardioPerAct: {},
    cardioPer: 3,
    cardioLong: 0,
  });

describe('cardioNotes: one source for the notes', () => {
  const plan = (o: Partial<CardioPlan> = {}): CardioPlan => ({ ...defaultCardio(MON), acts: ['run'], ...o });
  it('a hard session made easy on a legs day: its day and the words Your week says', () => {
    const legs: LegsDay[] = [{ day: 2 }, { day: 5 }],
      w = weekPlan({ plan: plan({ perWeek: 3 }), date: MON, legs });
    expect(w.legsEasy).toEqual([{ day: 4, act: 'run', was: 'intervals', legs: 2 }]);
    expect(cardioNotes(w)).toEqual([{ day: 4, text: 'Easy run, not intervals: legs on Tuesday.' }]);
  });
  it('a session of your own with no day free: no day, said as Your week says it', () => {
    const fill = [1, 2, 3, 4, 5, 6].map(
        (day): CardioSession => ({ id: `s${day}x`, day, act: 'swim', type: 'easy', mins: 30 }),
      ),
      ride: CardioSession = { id: 'c9', day: 2, act: 'cycle', type: 'tempo', mins: 40, any: true },
      w = weekPlan({
        plan: {
          ...defaultCardio(MON),
          own: true,
          fixed: [...fill, ride],
          perWeek: 7,
          extra: [{ id: 'e1', act: 'other', name: 'Match', type: 'tempo', days: [0] }],
        },
        date: MON,
      });
    expect(cardioNotes(w)).toEqual([{ day: null, text: 'Tempo ride left out: no day free.' }]);
  });
  it('nothing to say: none', () => {
    expect(cardioNotes(null)).toEqual([]);
    expect(cardioNotes(weekPlan({ plan: plan({ perWeek: 3 }), date: MON, legs: [{ day: 1 }] }))).toEqual([]);
  });
  it('Your week’s preview says the same words', () => {
    expect(F.previewWeek(sharer(), T).notes).toContain(EASY);
  });
});

describe('the saved plan’s week carries them', () => {
  it('Exercise’s cardio week (cardioWeekOf) has the easy run made on Wednesday’s legs day', () => {
    firstRun();
    expect(F.saveArea('exercise', sharer())).toBeNull();
    const w = cardioWeekOf(addD(T, 2));
    expect(w?.legsEasy).toEqual([{ day: 3, act: 'run', was: expect.any(String), legs: 3 }]);
    expect(cardioNotes(w).map((n) => n.text)).toContain(EASY);
  });
});

describe('shown on Train on the day and on the Cardio plan; Today unchanged', () => {
  const save = (): void => {
    firstRun();
    expect(F.saveArea('exercise', sharer())).toBeNull();
  };
  it('Train on Wednesday says it under the Cardio list; Thursday doesn’t', () => {
    save();
    setUi({ date: addD(T, 2), tab: 'gym', sheet: null });
    expect(words('Train')).toContain(EASY);
    setUi({ date: addD(T, 3), tab: 'gym', sheet: null });
    expect(words('Train')).not.toContain(EASY);
  });
  it('the Cardio plan’s This week says it', () => {
    save();
    setUi({ date: T, tab: 'gym', sheet: null });
    expect(words('CardioPlanPage')).toContain(EASY);
  });
  it('Today never says it, on the day or any other', () => {
    save();
    for (let i = 0; i < 7; i++) {
      setUi({ date: addD(T, i), tab: 'today', sheet: null });
      expect(words('Today')).not.toContain('not intervals');
    }
  });
  it('your own week with every day taken: the Cardio plan says what was left out', () => {
    save();
    const p = exerciseOf(cfg()).plan?.cardio as CardioPlan,
      fill = [1, 2, 3, 4, 5, 6].map(
        (day): CardioSession => ({ id: `c${day}`, day, act: 'swim', type: 'easy', mins: 30 }),
      );
    A.saveCardioPlan(
      {
        ...p,
        own: true,
        fixed: [...fill, { id: 'c9', day: 2, act: 'cycle', type: 'tempo', mins: 40, any: true }],
        perWeek: 7,
        extra: [{ id: 'e1', act: 'other', name: 'Match', type: 'tempo', days: [0] }],
      },
      'test',
    );
    setUi({ date: T, tab: 'gym', sheet: null });
    expect(words('CardioPlanPage')).toContain('Tempo ride left out: no day free.');
  });
});
