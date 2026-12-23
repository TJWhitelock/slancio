// Yoga batch C on screen (owner, 19 Dec: recommended answers Q9 to Q12 and their mockups; "This hurts" removed, 21
// Dec). Item 17: an optional last Stretch step in workout mode and on a cardio session's sheet, from the four
// after-session routines (none after a yoga or pilates class, none until a size is chosen). Item 18: holds of 30 s at
// most when a session is coming up. Item 19: "Tick Stretch for today too?" asked once, remembered. Item 20: the Before
// bed routine and the Wind-down technique read-then-do, ticked until midday. Item 21: "What the research says" and
// "What stretching does", opened only by choice. Item 22: minutes a week per area in the stretch library, plainly, with
// no target. Nothing new on Today. Made-up data only.
import { fileURLToPath } from 'node:url';
import { createElement, type FunctionComponent } from 'react';
import { renderToStaticMarkup } from 'react-dom/server';
import { afterEach, beforeAll, beforeEach, describe, expect, it, vi } from 'vitest';
import * as A from '../../src/app/lib/actions.ts';
import { cfg, readDay } from '../../src/app/lib/docs.ts';
import { cardioPlannedOn } from '../../src/app/lib/exercise.ts';
import { sessionSoon, stretchWeek } from '../../src/app/lib/stretch.ts';
import { setUi } from '../../src/app/lib/ui.ts';
import { type CardioSession, defaultCardio } from '../../src/shared/model/cardio.ts';
import { addD, dow } from '../../src/shared/model/dates.ts';
import { saveCardio } from '../../src/shared/model/exerciseplan.ts';
import type { Cfg, Day } from '../../src/shared/model/types.ts';
import { MON, useDocs } from '../fixtures.ts';

type Screen = FunctionComponent<Record<string, unknown>>;
const S: Record<string, Screen> = {};
const load = async (file: string, name: string): Promise<void> => {
  const m = (await import(
    /* @vite-ignore */ fileURLToPath(new URL(`../../src/app/${file}`, import.meta.url))
  )) as Record<string, Screen>;
  S[name] = m[name] as Screen;
};
beforeAll(async () => {
  await load('views/train/Workout.tsx', 'Workout');
  await load('components/sheets/cardio.tsx', 'CardioLogSheet');
  await load('components/sheets/stretch.tsx', 'StretchSheet');
  await load('components/sheets/stretch.tsx', 'StretchEnd');
  await load('components/sheets/stretch.tsx', 'StretchesSheet');
  await load('components/sheets/routines.tsx', 'RoutineSheet');
  await load('components/sheets/meditate.tsx', 'TechniquesSheet');
  await load('components/sheets/meditate.tsx', 'TechniqueSheet');
  await load('views/Today.tsx', 'Today');
});
const html = (name: string, props: Record<string, unknown> = {}): string =>
  renderToStaticMarkup(createElement(S[name] as Screen, props));

// A Monday (a gym day in the fixtures, at 18:00), with the clock at 10:00.
const TODAY = addD(MON, 28);
const at = (hhmm: string, d = TODAY): void => {
  vi.setSystemTime(new Date(`${d}T${hhmm}:00`));
};
beforeEach(() => {
  vi.useFakeTimers({ toFake: ['Date'] });
  at('10:00');
  setUi({ date: TODAY, sheet: null });
});
afterEach(() => vi.useRealTimers());

const STRETCH = { k: 'hs', label: 'Stretch', sub: '', routine: 'stretch' as const };
const docs = (days: Record<string, Day> = {}, tweak: (c: Cfg) => void = () => {}): void => useDocs(days, tweak);

describe('item 17: the Stretch step in workout mode', () => {
  it('a last step after the exercises, matched to the workout, marked optional; never before the session', () => {
    docs({ [TODAY]: { gym: { choice: 'lowerA' } } }, (c) => {
      c.settings.stretchEnd = 5;
    });
    const h = html('Workout');
    expect(h).toContain('Last step');
    expect(h).toContain('Stretch, 5 minutes');
    expect(h).toContain('After legs. Optional.');
    expect(h.indexOf('Up next')).toBeLessThan(h.indexOf('Last step'));
  });
  it('an upper-body workout gets After upper body; 10 minutes says so', () => {
    docs({ [TODAY]: { gym: { choice: 'upper' } } }, (c) => {
      c.settings.stretchEnd = 10;
    });
    const h = html('Workout');
    expect(h).toContain('Stretch, 10 minutes');
    expect(h).toContain('After upper body. Optional.');
  });
  it('no step with No, with no answer, or on a day gone by', () => {
    docs({ [TODAY]: { gym: { choice: 'lowerA' } } }, (c) => {
      c.settings.stretchEnd = 0;
    });
    expect(html('Workout')).not.toContain('Last step');
    docs({ [TODAY]: { gym: { choice: 'lowerA' } } });
    expect(html('Workout')).not.toContain('Last step');
    const past = addD(TODAY, -1);
    docs({ [past]: { gym: { choice: 'lowerA' } } }, (c) => {
      c.settings.stretchEnd = 5;
    });
    setUi({ date: past });
    expect(html('Workout')).not.toContain('Last step');
  });
});

describe('item 17: the Stretch step on a cardio session', () => {
  const cardio = (fixed: CardioSession[] = [], size: 0 | 5 | 10 | null = 5): void =>
    docs({}, (c) => {
      const r = saveCardio(c, { ...defaultCardio(MON), perWeek: 7, fixed }, MON);
      if (r.ok) c.exercise = r.cfg.exercise;
      if (size !== null) c.settings.stretchEnd = size;
    });
  const todays = (): string => {
    const s = cardioPlannedOn(TODAY)[0];
    if (!s) throw new Error('no session today');
    return s.id;
  };
  it('a run: After a run, as its last step, optional', () => {
    cardio();
    const h = html('CardioLogSheet', { d: TODAY, id: todays() });
    expect(h).toContain('Last step');
    expect(h).toContain('Stretch, 5 minutes');
    expect(h).toContain('After a run. Optional.');
  });
  it('none after a yoga class, none until a size is chosen, none on another day', () => {
    cardio([{ id: 'c1', day: dow(TODAY), act: 'class', type: 'easy', cls: 'yoga', mins: 60 }]);
    expect(html('CardioLogSheet', { d: TODAY, id: 'c1' })).not.toContain('Last step');
    cardio([], null);
    expect(html('CardioLogSheet', { d: TODAY, id: todays() })).not.toContain('Last step');
  });
});

describe('the session’s stretch: read first, then the player', () => {
  it('the list first: each stretch with its hold, Start and At my own pace; no line repeating the row', () => {
    docs();
    const h = html('StretchSheet', { id: 'run', size: 5 });
    expect(h).toContain('After a run');
    // Review (fluff): the row in the session already says "Stretch, 5 minutes" and "Optional.", and the library is in
    // Settings › Exercise.
    expect(h).not.toContain('Stretch, 5 minutes');
    expect(h).not.toContain('Optional.');
    expect(h).not.toContain('Choose another');
    expect(h).toContain('Calf stretch at a wall');
    expect(h).toContain('30 s each side');
    expect(h).toContain('>Start<');
    expect(h).toContain('At my own pace');
    expect(h).toContain('Anything to leave out?');
    expect(h).not.toContain('Holds are 30 s at most');
  });
  it('10 minutes: two holds a side', () => {
    docs();
    expect(html('StretchSheet', { id: 'legs', size: 10 })).toContain('2 × 30 s each side');
  });
  it('from the library with no size chosen: the sizes, none picked, and Start waits', () => {
    docs();
    const h = html('StretchSheet', { id: 'upper' });
    expect(h).toMatch(/aria-pressed="false"[^>]*>5 min</);
    expect(h).toMatch(/aria-pressed="false"[^>]*>10 min</);
    expect(h).toMatch(/disabled=""[^>]*>Start</);
  });
});

describe('item 18: before a session, holds of 30 s at most', () => {
  it('a gym session within the hour (or a workout open with nothing ticked) is a session coming up', () => {
    docs();
    at('17:30');
    expect(sessionSoon()).toBe(true);
    at('10:00');
    expect(sessionSoon()).toBe(false);
    at('19:30');
    expect(sessionSoon()).toBe(false);
    docs({ [TODAY]: { gym: { choice: 'lowerA' } } });
    at('10:00');
    expect(sessionSoon()).toBe(true);
    docs({ [TODAY]: { gym: { choice: 'lowerA', sets: { hipthrust: [{ r: 10, w: 40 }] } } } });
    expect(sessionSoon()).toBe(false);
  });
  it('a yoga routine opened then holds 30 s at most, says so, and has no +15 s', () => {
    docs({}, (c) => {
      c.habits.push({ k: 'hy', label: 'Yoga', sub: '', routine: 'yoga' });
    });
    at('17:30');
    const h = html('RoutineSheet', { id: 'floor', habit: 'hy' });
    expect(h).toContain('Holds are 30 s at most before a session.');
    expect(h).not.toMatch(/>(45|60|90|120) s</);
    at('10:00');
    const h2 = html('RoutineSheet', { id: 'floor', habit: 'hy' });
    expect(h2).not.toContain('Holds are 30 s at most');
    expect(h2).toContain('90 s');
  });
  it('the session’s own stretch opened before it starts is capped too; said only when a hold changed', () => {
    docs({ [TODAY]: { gym: { choice: 'upper' } } });
    const h = html('StretchSheet', { id: 'upper', size: 5 });
    expect(h).toContain('Holds are 30 s at most before a session.');
    expect(h).not.toContain('60 s');
    // After legs is all 30-second holds: nothing changed, nothing said.
    expect(html('StretchSheet', { id: 'legs', size: 5 })).not.toContain('Holds are 30 s at most');
  });
});

describe('item 19: “Tick Stretch for today too?”, asked once', () => {
  it('with a Stretch habit and no answer yet: asked, with three answers', () => {
    docs({}, (c) => {
      c.habits.push(STRETCH);
    });
    const end = A.stretchDone();
    expect(end).toEqual({ ask: true, ticked: false, label: 'Stretch' });
    const h = html('StretchEnd', { end });
    expect(h).toContain('Tick Stretch for today too?');
    for (const l of ['Yes, always', 'Not this time', 'No, keep them separate']) expect(h).toContain(`>${l}<`);
    expect(readDay(TODAY).hab?.hs).toBeUndefined();
  });
  it('Yes, always: ticked now and from then on, without asking', () => {
    docs({}, (c) => {
      c.habits.push(STRETCH);
    });
    A.answerStretchTick('always');
    expect(cfg().settings.stretchTick).toBe('always');
    expect(readDay(TODAY).hab?.hs).toBe(true);
    const end = A.stretchDone();
    expect(end).toEqual({ ask: false, ticked: true, label: 'Stretch' });
    expect(html('StretchEnd', { end })).toContain('Stretch is ticked for today.');
  });
  it('Not this time: nothing ticked or remembered; No, keep them separate: remembered, never asked again', () => {
    docs({}, (c) => {
      c.habits.push(STRETCH);
    });
    A.answerStretchTick('once');
    expect(cfg().settings.stretchTick).toBeUndefined();
    expect(readDay(TODAY).hab?.hs).toBeUndefined();
    A.answerStretchTick('never');
    expect(cfg().settings.stretchTick).toBe('never');
    const end = A.stretchDone();
    expect(end).toEqual({ ask: false, ticked: false, label: 'Stretch' });
    expect(html('StretchEnd', { end })).not.toContain('Tick Stretch');
    expect(readDay(TODAY).hab?.hs).toBeUndefined();
  });
  it('no Stretch habit (or one paused): never asked, and none is made', () => {
    docs();
    expect(A.stretchDone()).toEqual({ ask: false, ticked: false, label: null });
    expect(cfg().habits.some((h) => h.routine === 'stretch')).toBe(false);
    docs({}, (c) => {
      c.habits.push(STRETCH);
      c.settings.show.hs = false;
    });
    expect(A.stretchDone().ask).toBe(false);
  });
});

describe('item 20: wind-down, read then do, ticked until midday', () => {
  it('Before bed has “Read it, then put the phone down”; the Wind-down technique ticks last night before midday', () => {
    docs({}, (c) => {
      c.habits.push({ k: 'hy', label: 'Yoga', sub: '', routine: 'yoga' });
      c.habits.push({ k: 'hm', label: 'Meditate', sub: '', routine: 'meditate' });
    });
    expect(html('RoutineSheet', { id: 'bed', habit: 'hy' })).toContain('Read it, then put the phone down');
    expect(html('RoutineSheet', { id: 'floor', habit: 'hy' })).not.toContain('Read it, then put the phone down');
    at('09:00');
    let h = html('TechniqueSheet', { id: 'winddown', habit: 'hm' });
    expect(h).toContain('Tick Meditate for last night');
    at('12:30');
    h = html('TechniqueSheet', { id: 'winddown', habit: 'hm' });
    expect(h).not.toContain('for last night');
    expect(h).toContain('Tick Meditate');
  });
  it('the tick for last night goes to yesterday', () => {
    docs({}, (c) => {
      c.habits.push({ k: 'hm', label: 'Meditate', sub: '', routine: 'meditate' });
    });
    at('09:00');
    expect(A.tickLastNight('hm')).toBe(true);
    expect(readDay(addD(TODAY, -1)).hab?.hm).toBe(true);
    expect(readDay(TODAY).hab?.hm).toBeUndefined();
    at('13:00');
    expect(A.tickLastNight('hm')).toBe(false);
  });
});

describe('item 21: help screens, opened only by choice', () => {
  it('Meditate has “What the research says” as a row; the stretch library has no “What stretching does” (readiness P15)', () => {
    docs({}, (c) => {
      c.habits.push({ k: 'hm', label: 'Meditate', sub: '', routine: 'meditate' });
    });
    expect(html('TechniquesSheet', { habit: 'hm' })).toContain('What the research says');
    expect(html('StretchesSheet')).not.toContain('What stretching does');
  });
});

describe('item 22: the stretch library, with minutes a week per area', () => {
  it('the four routines; with a size chosen, the week’s minutes per area, plainly and with no target', () => {
    docs({}, (c) => {
      c.settings.stretchEnd = 5;
    });
    const h = html('StretchesSheet');
    for (const n of ['After a run', 'After a ride or row', 'After legs', 'After upper body']) expect(h).toContain(n);
    // Review (fluff): no "Routines" heading over them and no "5 stretches" under each.
    expect(h).not.toContain('>Routines<');
    expect(h).not.toMatch(/\d stretches/);
    expect(h).toContain('Minutes a week by area');
    expect(h).toContain('Hamstrings');
    expect(h).toMatch(/About (\d|½)/);
    expect(h).not.toMatch(/target|goal|plenty|enough|\bshould\b|\baim|missed|% /i);
  });
  it('planned from this week’s sessions at the size chosen: the fixtures’ three workouts (two leg, one upper)', () => {
    docs({}, (c) => {
      c.settings.stretchEnd = 5;
    });
    const w = stretchWeek(TODAY);
    expect(w.find((x) => x.area === 'Hamstrings')?.secs).toBe(60);
    expect(w.find((x) => x.area === 'Chest')?.secs).toBe(60);
  });
  it('with No or no answer: the routines only, no minutes', () => {
    docs();
    expect(html('StretchesSheet')).not.toContain('Minutes a week by area');
    expect(stretchWeek(TODAY)).toEqual([]);
  });
});

describe('nothing new on Today', () => {
  it('Today is the same with the stretch step on and answered as without', () => {
    docs({}, (c) => {
      c.habits.push(STRETCH);
    });
    const before = html('Today');
    docs({}, (c) => {
      c.habits.push(STRETCH);
      c.settings.stretchEnd = 10;
      c.settings.stretchTick = 'always';
    });
    expect(html('Today')).toBe(before);
  });
});
