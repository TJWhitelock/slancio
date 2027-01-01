// One source for a workout's length (Tom's review, 28 Dec, items 5, 12, 15, 19): the workouts as built for the length
// chosen. Every place says the same: the "Your workouts" cards and their facts, and the Change programme sheet, give
// the range of the sessions' own minutes, as Your week, Your first week and Your programme give each session's.
// Made-up answers only.
import { fileURLToPath } from 'node:url';
import { createElement, type FunctionComponent } from 'react';
import { renderToStaticMarkup } from 'react-dom/server';
import { describe, expect, it } from 'vitest';
import { buildSplit } from '../../src/shared/model/splits.ts';
import { type Answers, minsWords, recommend } from '../../src/shared/model/trainer.ts';
import { useDocs } from '../fixtures.ts';

// Back to it, building muscle, 75 minutes: Full body A comes to 55 and B to 60 (the weekly sets for the level are
// reached before the time).
const a: Answers = { days: 3, length: 75, level: 'back', aim: 'muscle', place: 'gym', avoid: [] };

describe('a workout’s length', () => {
  it('the card carries the sessions’ own range, as built for the length chosen', () => {
    const b = buildSplit('fb3', { aim: 'muscle', level: 'back', place: 'gym', length: 75 } as never) as NonNullable<
        ReturnType<typeof buildSplit>
      >,
      mins = b.order.map((k) => b.workouts[k]?.mins ?? 0),
      c = recommend(a, 30, 75).cards.find((x) => x.id === 'fb3');
    expect(c?.sessionRange).toEqual([Math.min(...mins), Math.max(...mins)]);
    expect(c?.sessionRange).toEqual([55, 60]);
  });
  it('said one way: a range when the sessions differ, one figure when they don’t', () => {
    expect(minsWords([55, 60])).toBe('about 55 to 60 min');
    expect(minsWords([65, 65])).toBe('about 65 min');
  });
  it('“Your workouts” says the range on its card and in its facts, never an average', async () => {
    useDocs();
    const m = (await import(
      /* @vite-ignore */ fileURLToPath(new URL('../../src/app/views/setup/SplitPicker.tsx', import.meta.url))
    )) as Record<string, FunctionComponent<Record<string, unknown>>>;
    const h = renderToStaticMarkup(
      createElement(m.SplitPage as FunctionComponent<Record<string, unknown>>, {
        a,
        options: ['fb3', 'ulfb3'],
        value: null,
        onPick: () => {},
        onDone: () => {},
        noOwn: true,
        length: 75,
      }),
    );
    expect(h).toContain('about 55 to 60 min');
    expect(h).not.toMatch(/about 60 min/);
  });
});

describe('Your first week and Your Monday', () => {
  it('a gym time says the workout’s own minutes, not the time held for it', async () => {
    const { dayRows } = await import('../../src/app/lib/lastlook.ts');
    const { suggestion } = await import('../../src/app/lib/plan.ts');
    const { cfg } = await import('../../src/app/lib/docs.ts');
    const { MON } = await import('../fixtures.ts');
    useDocs({}, (c) => {
      for (const w of Object.values(c.workouts)) w.mins = 45;
    });
    const w = cfg().workouts[suggestion(MON).choice];
    expect(w?.mins).toBe(45);
    const row = dayRows(MON).find((r) => r.cls === 's-train' && r.at === '18:00');
    expect(row?.label).toBe(`${w?.name} · about 45 min`);
  });
});

describe('when the workouts come out shorter than the length chosen (owner, 28 Dec: show the real time)', () => {
  it('Your training week says so once: the real time and why', async () => {
    const F = await import('../../src/app/lib/flow.ts');
    useDocs();
    const d = (o: Partial<import('../../src/app/lib/flow.ts').ExDraft>) => ({
      ...F.exDraft(),
      gym: true,
      place: 'gym' as 'gym' | 'home',
      level: 'back' as 'back' | 'some' | 'new',
      aim: 'muscle' as const,
      lifts: 3,
      liftAvail: [0, 1, 2, 3, 4, 5, 6],
      cardioAvail: [0, 1, 2, 3, 4, 5, 6],
      ...o,
    });
    // Batch D: one line under How long, what the answer changes, then the real time and why when shorter.
    expect(F.liftMinsLine(d({ liftMins: 75 }))).toMatch(
      /^75 min: \d+( to \d+)? exercises, up to 3 sets each\. About 55 to 60 min, as your weekly sets are spread over 3 days\.$/,
    );
    // Some experience, general fitness: the mockup's person (7 exercises, 4 sets on the main lifts, about 65 min).
    expect(F.liftMinsLine(d({ level: 'some', aim: 'general', liftMins: 75 }))).toBe(
      '75 min: 7 exercises, up to 4 sets each. About 65 min, as your weekly sets are spread over 3 days.',
    );
    // Its reason is the real one (review 3): one day said as one; new lifters' fewer sets; the kit at home.
    expect(F.liftMinsLine(d({ level: 'some', aim: 'general', lifts: 1, liftMins: 75 }))).toMatch(
      /About \d+ min, as your weekly sets are spread over 1 day\.$/,
    );
    expect(F.liftMinsLine(d({ level: 'new', aim: 'general', liftMins: 75 }))).toMatch(
      /About [\d to]+ min, as new lifters start with fewer sets\.$/,
    );
    expect(F.liftMinsLine(d({ place: 'home', kit: [], liftMins: 75 }))).toMatch(
      /About [\d to]+ min with what you have at home\.$/,
    );
    // As long as chosen: what it changes only. Nothing chosen yet: what it sets.
    expect(F.liftMinsLine(d({ liftMins: 45 }))).toMatch(/^45 min: \d+( to \d+)? exercises, up to \d sets each\.$/);
    // Before picking, the longest these answers reach (set-up audit C22).
    expect(F.liftMinsLine(d({ liftMins: null }))).toMatch(
      /^Sets how many exercises and sets each workout has\.( With your answers, workouts last about \d+( to \d+)? min at most\.)?$/,
    );
  });
});

describe('at 65 and over (review 3): the cards and Change programme build as the plan is saved', () => {
  it('the gentler level and the older lifter’s choices, for the card and for Change programme alike', async () => {
    const { choose } = await import('../../src/shared/model/trainer.ts');
    const { liftLevel, OLDER } = await import('../../src/shared/model/splits.ts');
    const old: Answers = { days: 3, length: 75, level: 'experienced', aim: 'muscle', place: 'gym', avoid: [] },
      age = OLDER + 5,
      b = buildSplit('fb3', {
        aim: 'muscle',
        level: liftLevel('experienced', age),
        place: 'gym',
        length: 75,
        older: true,
      } as never) as NonNullable<ReturnType<typeof buildSplit>>,
      mins = b.order.map((k) => b.workouts[k]?.mins ?? 0),
      want = [Math.min(...mins), Math.max(...mins)];
    expect(recommend(old, age, 75).cards.find((x) => x.id === 'fb3')?.sessionRange).toEqual(want);
    expect(choose(old, 'fb3', 75, age).card.sessionRange).toEqual(want);
  });
  it('Change programme’s sheet says the minutes of the plan as it will be built, from the age in About you', async () => {
    const { liftLevel } = await import('../../src/shared/model/splits.ts');
    const old: Answers = { days: 3, length: 75, level: 'experienced', aim: 'muscle', place: 'gym', avoid: [] };
    useDocs({}, (c) => {
      c.settings.born = '1955-01';
    });
    const b = buildSplit('fb3', {
        aim: 'muscle',
        level: liftLevel('experienced', 70),
        place: 'gym',
        length: 75,
        older: true,
      } as never) as NonNullable<ReturnType<typeof buildSplit>>,
      mins = b.order.map((k) => b.workouts[k]?.mins ?? 0),
      want = minsWords([Math.min(...mins), Math.max(...mins)]),
      young = minsWords(recommend(old, 30, 75).cards.find((x) => x.id === 'fb3')?.sessionRange ?? [0, 0]);
    // Only a real test while the two differ.
    expect(want).not.toBe(young);
    const { SplitSheet } = (await import(
      /* @vite-ignore */ fileURLToPath(new URL('../../src/app/components/sheets/trainer.tsx', import.meta.url))
    )) as { SplitSheet: FunctionComponent<{ id: string; a: Answers }> };
    const h = renderToStaticMarkup(createElement(SplitSheet, { id: 'fb3', a: old }));
    expect(h).toContain(`, ${want} each.`);
  });
});
