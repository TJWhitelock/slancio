// Untimed cardio is any time that day (onboarding feedback, 30 Dec, point 7): with Days and times, a cardio session
// with no time of its own gets none made up (it was the free time after work, or 09:00 on a day without work, with a
// reminder at it). Plan week says "Add a time", and a time picked there is for that day only. Your first week's Times
// row shows no made-up time. A time set still takes it, as before. Made-up data only; the clock is pinned.
import { fileURLToPath } from 'node:url';
import { createElement, type FunctionComponent } from 'react';
import { renderToStaticMarkup } from 'react-dom/server';
import { afterEach, beforeAll, beforeEach, describe, expect, it, vi } from 'vitest';
import * as A from '../../src/app/lib/actions.ts';
import { cfg, putPlan } from '../../src/app/lib/docs.ts';
import * as dated from '../../src/app/lib/dated.ts';
import { endFollows, freeTimeFor, placeDay } from '../../src/app/lib/planner.ts';
import { planSchedule } from '../../src/app/lib/remind.ts';
import { setUi } from '../../src/app/lib/ui.ts';
import * as F from '../../src/app/lib/flow.ts';
import { type CardioPlan, defaultCardio } from '../../src/shared/model/cardio.ts';
import { addD } from '../../src/shared/model/dates.ts';
import { saveCardio } from '../../src/shared/model/exerciseplan.ts';
import { MON, useDocs } from '../fixtures.ts';
import { both, firstRun } from './helpers.ts';

const DAY = addD(MON, 28),
  NINE = { s: '09:00', e: '17:30' };
const put = (o: Partial<CardioPlan> = {}): void => {
  const r = saveCardio(cfg(), { ...defaultCardio(MON), acts: ['run'], perWeek: 7, ...o }, MON);
  if (!r.ok) throw new Error(r.problem);
  putPlan(r.cfg);
};
/** Work nine to half five every weekday, and a run planned every day. */
const week = (o: Partial<CardioPlan> = {}): void => {
  useDocs({}, (c) => {
    c.settings.work = { v: 1, mode: 'same', week: [null, NINE, NINE, NINE, NINE, NINE, null] };
  });
  put(o);
};
const runs = (d: string) => placeDay(d).filter((p) => p.kind === 'cardio');
type Screen = FunctionComponent<Record<string, unknown>>;
const S: Record<string, Screen> = {};
beforeAll(async () => {
  const load = async (file: string, name: string): Promise<void> => {
    const m = (await import(
      /* @vite-ignore */ fileURLToPath(new URL(`../../src/app/${file}`, import.meta.url))
    )) as Record<string, Screen>;
    S[name] = m[name] as Screen;
  };
  await load('views/PlanWeek.tsx', 'PlanWeekPage');
  await load('components/sheets/planner.tsx', 'PlanAtSheet');
  await load('components/sheets/cardio.tsx', 'CardioLogSheet');
});
const html = (name: string, props: Record<string, unknown> = {}): string =>
  renderToStaticMarkup(createElement(S[name] as Screen, props));
beforeEach(() => {
  vi.useFakeTimers({ toFake: ['Date'] });
  vi.setSystemTime(new Date(`${DAY}T08:00:00`));
});
afterEach(() => {
  setUi({ date: DAY });
  vi.useRealTimers();
});

describe('no time made up', () => {
  it('a weekday with work and a day without: no time, so no 18:00 and no 09:00', () => {
    week();
    for (const d of [DAY, addD(DAY, 5)]) {
      const list = runs(d);
      expect(list.length, d).toBe(1);
      expect([list[0]?.s, list[0]?.e, list[0]?.clash], d).toEqual(['', '', null]);
    }
  });
  it('Today: no time, so no reminder at one', () => {
    week();
    const x = dated.timeline(DAY).find((i) => i.k === 'cardio');
    expect(x).toMatchObject({ t: '', e: '' });
    expect(planSchedule(DAY).filter(([k, kind]) => kind === 'w' && k.startsWith(DAY))).toEqual(
      // The gym's own time only (the fixture's Monday block at 18:00).
      [[`${DAY}T18:00`, 'w']],
    );
  });
  it('a Cardio start time set: every session at it, as before', () => {
    week({ at: '06:30' });
    for (const d of [DAY, addD(DAY, 5)]) expect(runs(d).map((p) => p.s)).toEqual(['06:30']);
  });
});

describe('Plan week: "Add a time", that day only', () => {
  it('the row says Add a time, never Suggested time; nothing is saved until a time is picked', () => {
    week();
    setUi({ date: DAY, week: DAY });
    const h = html('PlanWeekPage');
    expect(h).toContain('Add a time');
    expect(h).not.toContain('Suggested time');
    const key = runs(DAY)[0]?.key as string,
      sheet = html('PlanAtSheet', { d: DAY, k: key });
    // A free time to pick, and the boxes empty.
    expect(sheet).toMatch(/Free at \d\d:\d\d/);
    expect(sheet).not.toMatch(/class="pickbtn"[^>]*><span class="num">\d\d:\d\d</);
    expect(dated.timeline(DAY).find((i) => i.k === 'cardio')?.t).toBe('');
  });
  it('a time picked: that day at it (and reminded), the next week still any time', () => {
    week();
    const p = runs(DAY)[0];
    if (!p?.at) throw new Error('no run');
    expect(A.planAt(DAY, p.at, { s: '19:00', e: '19:30' })).toBe(true);
    expect(runs(DAY).map((x) => x.s)).toEqual(['19:00']);
    expect(dated.timeline(DAY).find((i) => i.k === 'cardio')?.t).toBe('19:00');
    expect(planSchedule(DAY).some(([k, kind]) => kind === 'w' && k === `${DAY}T19:00`)).toBe(true);
    expect(runs(addD(DAY, 7)).map((x) => x.s)).toEqual(['']);
  });
  it('today, the free time offered is never one gone by: from now on, to the next 5 minutes, or none', () => {
    week();
    const run = () => runs(DAY)[0];
    // Work to 17:30, the gym 18:00–19:00 and study 19:30–21:00: at 21:02 the first free time is 21:05.
    vi.setSystemTime(new Date(`${DAY}T21:02:00`));
    const p = run();
    if (!p) throw new Error('no run');
    expect(freeTimeFor(DAY, p)?.s).toBe('21:05');
    expect(html('PlanAtSheet', { d: DAY, k: p.key })).toContain('Free at 21:05');
    // Too late to fit the run before bed (23:00): none offered.
    vi.setSystemTime(new Date(`${DAY}T22:50:00`));
    expect(freeTimeFor(DAY, p)).toBeNull();
    expect(html('PlanAtSheet', { d: DAY, k: p.key })).not.toContain('Free at');
    // Another day keeps its whole day: the time nearest half an hour after work.
    expect(freeTimeFor(addD(DAY, 1), runs(addD(DAY, 1))[0] as typeof p)?.s).toBe('18:00');
  });
  it('the end follows the start until it is changed by hand', () => {
    let t = { s: '', e: '', own: false };
    t = endFollows(t, { s: '18:00' }, 30);
    expect(t).toEqual({ s: '18:00', e: '18:30', own: false });
    t = endFollows(t, { s: '19:00' }, 30);
    expect(t).toEqual({ s: '19:00', e: '19:30', own: false });
    t = endFollows(t, { e: '20:00' }, 30);
    t = endFollows(t, { s: '19:15' }, 30);
    expect(t).toEqual({ s: '19:15', e: '20:00', own: true });
  });
  it('the cardio sheet offers Add a time while it has none', () => {
    week();
    setUi({ date: DAY });
    const id = runs(DAY)[0]?.cardio?.id as string;
    expect(html('CardioLogSheet', { d: DAY, id })).toContain('Add a time');
    week({ at: '06:30' });
    expect(html('CardioLogSheet', { d: DAY, id })).not.toContain('Add a time');
  });
});

describe('set-up says it, and Your first week shows no made-up time', () => {
  it('the line under Cardio start time', () => {
    expect(F.cardioTimeLine(both())).toBe('Not set: any time that day.');
  });
  it('no Cardio start time: the Times row has no cardio time, and its Cardio row is still there to add one', () => {
    vi.setSystemTime(new Date('2026-12-28T12:00:00Z'));
    firstRun();
    F._resetFlowForTest();
    expect(F.saveArea('exercise', both({ gym: false, cardioActs: ['run'], cardioTime: '' }))).toBeNull();
    expect(F.cardioTimes()).toBe('');
    expect(F.cardioTimesNow()).toBe('');
    expect(F.timesNow()).not.toMatch(/cardio|Cardio/);
    expect(F.timesTargets()).toContain('cardio');
  });
});
