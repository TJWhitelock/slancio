// Phase L3: the Planner and real times. Work hours (the same each week, a rota, changing every week, and one-off days),
// dated so days gone by keep theirs; the Planner fitting gym, cardio and study around work, waking, bedtime and the
// hidden meal windows; and Today's timeline with what really happened (plan = intention, log = what happened): a
// workout started in the app and study done with the timer at their real times, ad-hoc study as rows of their own,
// cardio and classes as ticks with "When did you go?", and meals by part of the day. Made-up data only.
import { fileURLToPath } from 'node:url';
import { createElement, type FunctionComponent } from 'react';
import { renderToStaticMarkup } from 'react-dom/server';
import { afterAll, afterEach, beforeAll, describe, expect, it, vi } from 'vitest';
import { cfg, readDay } from '../../src/app/lib/docs.ts';
import * as dated from '../../src/app/lib/dated.ts';
import { commit } from '../../src/app/lib/changes/dated.ts';
import * as gym from '../../src/app/lib/changes/gym.ts';
import * as exCh from '../../src/app/lib/changes/exercise.ts';
import * as studyCh from '../../src/app/lib/changes/study.ts';
import { dayCounts } from '../../src/app/lib/plan.ts';
import { clashOf, type Frame, frameOf, freeSlot, placeDay, spanOf, workDay } from '../../src/app/lib/planner.ts';
import { DEFAULT_WINDOWS } from '../../src/app/lib/mealtimes.ts';
import * as wk from '../../src/app/lib/workplan.ts';
import { setUi } from '../../src/app/lib/ui.ts';
import { addD, wkStart } from '../../src/shared/model/dates.ts';
import { defaultCardio } from '../../src/shared/model/cardio.ts';
import { saveCardio } from '../../src/shared/model/exerciseplan.ts';
import { versionOn, withHistory } from '../../src/shared/model/history.ts';
import { mergePlan } from '../../src/shared/model/merge.ts';
import { carrySave, FMT, FMT_WORKOUT, FMT_STUDY2 } from '../../src/shared/model/carry.ts';
import { cleanCfg, cleanDay } from '../../src/shared/model/validate.ts';
import {
  cleanWork,
  cycleWeek,
  onDay,
  patternShift,
  rotaShift,
  tidyWork,
  type WorkHours,
  type WorkWeek,
  workBlocks,
  workOn,
} from '../../src/shared/model/work.ts';
import type { Cfg, Day } from '../../src/shared/model/types.ts';
import { MON, useDocs } from '../fixtures.ts';

const NINE = { s: '09:00', e: '17:30' },
  LATE = { s: '14:00', e: '22:00' },
  NIGHT = { s: '22:00', e: '06:00' };
/** A week, Sunday first (as Date counts), from Monday-first shifts. */
const week = (mon: (typeof NINE | null)[]): WorkWeek => [mon[6] ?? null, ...mon.slice(0, 6)];
const SAME: WorkHours = { v: 1, mode: 'same', week: week([NINE, NINE, NINE, NINE, NINE, null, null]) };

describe('work hours: what a day’s work is', () => {
  const tz = process.env.TZ;
  beforeAll(() => {
    // The UK, whose clocks change on 29 March and 25 October 2026: a rota must keep its place across both.
    process.env.TZ = 'Europe/London';
  });
  afterAll(() => {
    // Unset again if it was unset (assigning undefined would set the text "undefined").
    if (tz === undefined) delete process.env.TZ;
    else process.env.TZ = tz;
  });
  it('the same each week: each weekday its own hours or a day off', () => {
    expect(patternShift(SAME, '2026-12-07')).toEqual(NINE); // a Monday
    expect(patternShift(SAME, '2026-12-12')).toBeNull(); // a Saturday
  });
  it('a 3-week rota repeats every three weeks from week 1’s Monday, before the start too, across both clock changes', () => {
    const w1 = week([NINE, NINE, NINE, NINE, NINE, null, null]),
      w2 = week([LATE, LATE, null, null, LATE, LATE, null]),
      w3 = week([null, NIGHT, NIGHT, NIGHT, null, null, null]),
      rota = { kind: 'cycle' as const, from: '2026-03-18', weeks: [w1, w2, w3] };
    // A start mid-week counts from its Monday.
    expect(cycleWeek(rota, '2026-03-16')).toBe(0);
    expect(cycleWeek(rota, '2026-03-22')).toBe(0);
    // 29 March (clocks go forward) is the Sunday of week 2; the next day is week 3.
    expect(cycleWeek(rota, '2026-03-29')).toBe(1);
    expect(cycleWeek(rota, '2026-03-30')).toBe(2);
    expect(cycleWeek(rota, '2026-04-06')).toBe(0);
    // Over the October change, 31 weeks on: still in step (31 % 3 = 1).
    expect(cycleWeek(rota, addD('2026-03-16', 31 * 7))).toBe(1);
    expect(cycleWeek(rota, '2026-10-25')).toBe(cycleWeek(rota, '2026-10-19'));
    expect(cycleWeek(rota, '2026-10-26')).toBe((cycleWeek(rota, '2026-10-19') + 1) % 3);
    // Before the start the rota runs backwards in step: the week before week 1 is week 3.
    expect(cycleWeek(rota, '2026-03-09')).toBe(2);
    // Each day's shift is its week's.
    expect(rotaShift(rota, '2026-03-31')).toEqual(NIGHT); // week 3, a Tuesday
    expect(rotaShift(rota, '2026-03-28')).toEqual(LATE); // week 2, a Saturday
    // Every day for a year: the week counted by dates is the week counted by Mondays.
    for (let i = 0; i < 365; i++) {
      const d = addD('2026-03-16', i);
      expect(cycleWeek(rota, d), d).toBe(Math.floor(i / 7) % 3);
    }
  });
  it('days on and days off count by calendar days across the clock changes, before the start too', () => {
    const r = { kind: 'onoff' as const, from: '2026-03-27', on: 4, off: 4, shift: NIGHT };
    const pattern = Array.from({ length: 16 }, (_, i) => (onDay(r, addD('2026-03-27', i)) ? 1 : 0)).join('');
    expect(pattern).toBe('1111000011110000');
    // 200 days on, across October's change too: the pattern never slips.
    for (let i = 0; i < 240; i++) expect(onDay(r, addD('2026-03-27', i))).toBe(i % 8 < 4);
    expect(onDay(r, '2026-03-26')).toBe(false); // the day before the start is the last day off
    expect(onDay(r, '2026-03-23')).toBe(false);
    expect(onDay(r, '2026-03-22')).toBe(true); // the four days before those were on
    expect(rotaShift(r, '2026-03-27')).toEqual(NIGHT);
  });
  it('changes every week: a week not set yet is filled in from the last week set', () => {
    const w: WorkHours = {
      v: 1,
      mode: 'weekly',
      week: SAME.week,
      weeks: { '2026-12-07': week([LATE, null, LATE, null, LATE, null, null]) },
    };
    expect(patternShift(w, '2026-11-30')).toEqual(NINE); // before any week set: the usual week
    expect(patternShift(w, '2026-12-07')).toEqual(LATE);
    expect(patternShift(w, '2026-12-08')).toBeNull();
    // The weeks after, until another is set, are filled in from it.
    expect(patternShift(w, '2026-12-14')).toEqual(LATE);
    expect(patternShift(w, '2027-01-04')).toEqual(LATE);
  });
  it('one-off days: an extra shift, other hours, leave and a day off, for that day only', () => {
    const w: WorkHours = {
      ...SAME,
      once: {
        '2026-12-12': { k: 'shift', s: '10:00', e: '16:00' },
        '2026-12-08': { k: 'leave' },
        '2026-12-09': { k: 'off' },
        '2026-12-10': { k: 'shift', s: '12:00', e: '20:00' },
      },
    };
    expect(workOn(w, '2026-12-12')).toEqual({
      shift: { s: '10:00', e: '16:00' },
      once: w.once?.['2026-12-12'],
      usual: null,
    });
    expect(workOn(w, '2026-12-08').shift).toBeNull();
    expect(workBlocks(w, '2026-12-08')).toEqual([{ id: 'leaveday', s: '', e: '', label: 'On leave', kind: 'note' }]);
    expect(workBlocks(w, '2026-12-09')).toEqual([]);
    expect(workBlocks(w, '2026-12-10')[0]).toMatchObject({ s: '12:00', e: '20:00', label: 'Work' });
    // The days around them keep the pattern.
    expect(workOn(w, '2026-12-11').shift).toEqual(NINE);
    expect(workOn(w, '2026-12-15').shift).toEqual(NINE);
  });
  it('cleaning: junk drops, limits hold, and a later version is kept as it is (read as none)', () => {
    expect(cleanWork(null)).toBeNull();
    expect(cleanWork({ v: 1, mode: 'rota' })).toEqual({ v: 1, mode: 'same', week: Array(7).fill(null) });
    const bad = cleanWork({
      v: 1,
      mode: 'same',
      week: [
        { s: '9:00', e: '17:00' },
        { s: '09:00', e: '09:00' },
        { s: '09:00', e: '17:00', x: '<b>' },
      ],
      once: { '2026-02-30': { k: 'leave' }, __proto__: { k: 'off' }, '2026-12-08': { k: 'shift', s: '10:00' } },
      weeks: { '2026-12-08': SAME.week, '2026-12-07': SAME.week },
      rota: { kind: 'cycle', from: '2026-12-09', weeks: [SAME.week] },
    }) as WorkHours;
    expect(bad.week.slice(0, 3)).toEqual([null, null, { s: '09:00', e: '17:00' }]);
    expect(bad.once).toBeUndefined();
    expect(Object.keys(bad.weeks ?? {})).toEqual(['2026-12-07']);
    expect(bad.rota).toBeUndefined();
    const many = cleanWork({
      ...SAME,
      once: Object.fromEntries(Array.from({ length: 300 }, (_, i) => [addD('2026-01-01', i), { k: 'off' }])),
    }) as WorkHours;
    expect(Object.keys(many.once ?? {})).toHaveLength(120);
    expect(cleanWork({ v: 2, anything: 1 })).toEqual({ v: 2, anything: 1 });
    expect(
      cleanWork({ v: 1, mode: 'rota', week: [], rota: { kind: 'onoff', from: '2026-12-01', on: 0, off: 2 } })?.mode,
    ).toBe('same');
    // Tidying keeps the last week set (the pre-fill) and drops one-off days long gone.
    const t = tidyWork(
      { ...SAME, mode: 'weekly', weeks: { '2026-01-05': SAME.week }, once: { '2026-01-06': { k: 'off' } } },
      '2026-12-10',
    );
    expect(Object.keys(t.weeks ?? {})).toEqual(['2026-01-05']);
    expect(t.once).toBeUndefined();
  });
});

/* ----- dated: the past never changes ----- */
const TODAY = addD(MON, 21); // Mon 7 Dec 2026
beforeAll(() => {
  vi.useFakeTimers({ toFake: ['Date'] });
  vi.setSystemTime(new Date(`${TODAY}T18:30:00`));
});
afterAll(() => vi.useRealTimers());
afterEach(() => setUi({ date: TODAY }));

const workOf = (d: string) => dated.blocksFor(d).base.filter((b) => b.label === 'Work' || b.label === 'On leave');
const store = (r: ReturnType<typeof wk.saveWork>): void => {
  if (!r.ok) throw new Error(r.problem);
  commit(r);
};

describe('work hours are dated: changes apply from today, days gone by keep theirs', () => {
  it('saving hours takes the weekly plan’s own Work blocks out from today, and every day before keeps them', () => {
    useDocs();
    const before = Array.from({ length: 21 }, (_, i) => addD(MON, i)).map((d) => [d, workOf(d)]);
    store(wk.saveWork(cfg(), { v: 1, mode: 'same', week: week([LATE, null, null, null, null, null, null]) }, TODAY));
    // Today: the new hours; the Work block is gone from the week from today.
    expect(workOf(TODAY)).toEqual([{ id: 'workday', s: '14:00', e: '22:00', label: 'Work', kind: 'note' }]);
    expect((cfg().schedule[1] ?? []).some((b) => b.label === 'Work')).toBe(false);
    // Every day gone by: exactly as before.
    for (const [d, w] of before) expect(workOf(d as string), d as string).toEqual(w);
    // A one-off change today, then a rota from tomorrow's week: still nothing before today changes.
    store(wk.setWorkDay(cfg(), addD(TODAY, 2), { k: 'leave' }, TODAY));
    expect(workOf(addD(TODAY, 2))).toEqual([{ id: 'leaveday', s: '', e: '', label: 'On leave', kind: 'note' }]);
    for (const [d, w] of before) expect(workOf(d as string), d as string).toEqual(w);
  });
  it('a change made today leaves yesterday’s hours; days gone by and weeks gone by are refused', () => {
    useDocs();
    store(wk.saveWork(cfg(), SAME, addD(TODAY, -1)));
    const y = workOf(addD(TODAY, -1));
    store(wk.saveWork(cfg(), { ...SAME, week: week([LATE, LATE, LATE, LATE, LATE, null, null]) }, TODAY));
    expect(workOf(addD(TODAY, -1))).toEqual(y);
    expect(workOf(TODAY)[0]).toMatchObject(LATE);
    expect(wk.setWorkDay(cfg(), addD(TODAY, -1), { k: 'off' }, TODAY)).toMatchObject({ ok: false, reason: 'gone-by' });
    expect(wk.setWorkWeek(cfg(), wkStart(addD(TODAY, -7)), SAME.week, TODAY)).toMatchObject({
      ok: false,
      reason: 'gone-by',
    });
    // This week is still open (only its days to come read the change).
    expect(wk.setWorkWeek(cfg(), wkStart(TODAY), SAME.week, TODAY).ok).toBe(true);
  });
  it('a junk or half-made rota is refused, and a newer version’s hours are never saved over', () => {
    useDocs();
    expect(
      wk.saveWork(
        cfg(),
        { v: 1, mode: 'rota', week: SAME.week, rota: { kind: 'onoff', from: TODAY, on: 0, off: 3, shift: NINE } },
        TODAY,
      ),
    ).toMatchObject({ ok: false });
    useDocs({}, (c) => {
      c.settings.work = { v: 2, later: true };
    });
    expect(wk.saveWork(cfg(), SAME, TODAY)).toMatchObject({ ok: false, reason: 'read-only' });
    expect(wk.setWorkDay(cfg(), TODAY, { k: 'off' }, TODAY)).toMatchObject({ ok: false, reason: 'read-only' });
  });
  it('travels: an older app’s save (format 7) keeps the stored hours and their past; an older copy takes the other device’s', () => {
    useDocs();
    store(wk.saveWork(cfg(), { ...SAME, mode: 'weekly' }, addD(TODAY, -3)));
    store(wk.setWorkDay(cfg(), addD(TODAY, 1), { k: 'off' }, TODAY));
    const stored = structuredClone(cfg());
    // The L2 build's save: it can't know the hours, and drops them (and their history entries).
    const old = structuredClone(stored) as Cfg & { history?: { changes: { before: { settings?: object } }[] } };
    delete old.settings.work;
    for (const ch of old.history?.changes ?? [])
      if (ch.before.settings) delete (ch.before.settings as { work?: unknown }).work;
    const back = carrySave('cfg', old, stored, 7, TODAY) as Cfg;
    expect(back.settings.work).toEqual(stored.settings.work);
    // Every day, gone by or to come, reads the same hours as the account had them.
    for (let i = -10; i < 5; i++) {
      const dd = addD(TODAY, i);
      expect(versionOn(back, dd).settings.work ?? null, dd).toEqual(versionOn(stored, dd).settings.work ?? null);
    }
    // Format 8 brought the hours (FMT_L3); the follow-ups made it 9, the last name 10, your own colour 11, sex 12.
    expect(FMT).toBe(FMT_STUDY2);
    // Sync: an older copy from before the hours were stored takes them.
    const mine = cleanCfg(structuredClone(useStarterPlan()));
    expect(mergePlan(mine, stored, TODAY).settings.work).toEqual(stored.settings.work);
  });
});
function useStarterPlan(): Cfg {
  useDocs();
  return structuredClone(cfg());
}

/* ----- the Planner ----- */
const frame = (o: Partial<Frame> = {}): Frame => ({
  wake: 7 * 60,
  bed: 23 * 60,
  work: [],
  meals: { ...DEFAULT_WINDOWS },
  ...o,
});
describe('the Planner: fitting things around work, waking, bedtime and meals', () => {
  it('says what a time clashes with, in order: work, outside the day, a meal (exercise only), something else', () => {
    const f = frame({ work: [spanOf('14:00', '22:00')] });
    const ex = { exercise: true, hard: true };
    expect(clashOf(spanOf('18:00', '19:00'), f, [], ex)).toBe('work');
    expect(clashOf(spanOf('06:00', '06:45'), f, [], ex)).toBe('sleep');
    expect(clashOf(spanOf('22:30', '23:30'), f, [], ex)).toBe('sleep');
    // A hard session ends an hour before bedtime; anything else may run up to it.
    expect(clashOf(spanOf('22:00', '22:45'), frame(), [], ex)).toBe('sleep');
    expect(clashOf(spanOf('22:00', '22:45'), frame(), [], { exercise: false, hard: false })).toBeNull();
    // Not the gym straight after lunch: meals have no time, so lunch counts as eaten at its window's start (12:00);
    // a hard session waits an hour after it, an easy one only until it is eaten.
    expect(clashOf(spanOf('12:45', '13:30'), frame(), [], ex)).toBe('meal');
    expect(clashOf(spanOf('13:30', '14:30'), frame(), [], ex)).toBeNull();
    expect(clashOf(spanOf('12:45', '13:30'), frame(), [], { exercise: true, hard: false })).toBeNull();
    expect(clashOf(spanOf('12:15', '13:00'), frame(), [], { exercise: true, hard: false })).toBe('meal');
    // Starting at or before a meal's window is fine: the meal comes after (the gym at 18:00, then dinner).
    expect(clashOf(spanOf('18:00', '19:00'), frame(), [], ex)).toBeNull();
    expect(clashOf(spanOf('07:00', '07:45'), frame(), [], ex)).toBeNull();
    // Study can sit across a meal.
    expect(clashOf(spanOf('12:30', '13:30'), frame(), [], { exercise: false, hard: false })).toBeNull();
    expect(clashOf(spanOf('10:00', '11:00'), frame(), [spanOf('10:30', '11:30')], ex)).toBe('overlap');
  });
  it('finds the nearest free time that clashes with nothing, or none', () => {
    const f = frame({ work: [spanOf('09:00', '17:30')] });
    const s = freeSlot(60, f, [], { exercise: true, hard: true, near: 18 * 60 });
    // After work (17:30): 18:00 itself is free (dinner comes after).
    expect(s).toEqual({ s: 18 * 60, e: 19 * 60 });
    // Asked for 18:30, which is too soon after dinner (18:00): the nearest free time is 18:00 again, not 18:30–19:15.
    expect(freeSlot(60, f, [], { exercise: true, hard: true, near: 18 * 60 + 30 })).toEqual({ s: 18 * 60, e: 19 * 60 });
    expect(clashOf(s as { s: number; e: number }, f, [], { exercise: true, hard: true })).toBeNull();
    expect(
      freeSlot(600, frame({ work: [spanOf('08:00', '20:00')] }), [], { exercise: false, hard: false, near: 0 }),
    ).toBeNull();
  });
  it('a gym session on a late shift clashes with work and is offered a free time; nothing moves by itself', () => {
    useDocs({}, (c) => {
      c.settings.work = { v: 1, mode: 'same', week: week([LATE, null, null, null, null, null, null]) };
    });
    const p = placeDay(TODAY).find((x) => x.kind === 'gym');
    expect(p).toMatchObject({ s: '18:00', e: '19:00', clash: 'work' });
    expect(p?.fix).toBeTruthy();
    const fix = p?.fix as { s: string; e: string };
    expect(clashOf(spanOf(fix.s, fix.e), frameOf(TODAY), [], { exercise: true, hard: true })).toBeNull();
    // Not straight after the shift into bedtime: a hard session ends an hour before bed (23:00 here).
    expect(fix.e <= '22:00').toBe(true);
    // The gym block itself is where it was until the person moves it.
    expect(dated.blocksFor(TODAY).base.find((b) => b.kind === 'gym')?.s).toBe('18:00');
    // Moved for that day only (Day.at): that day reads the new time, the next Monday its usual one.
    const r = wk.planAt(cfg(), readDay, TODAY, 'g', fix, TODAY);
    if (!r.ok) throw new Error(r.problem);
    commit(r);
    expect(dated.blocksFor(TODAY).base.find((b) => b.kind === 'gym')?.s).toBe(fix.s);
    expect(dated.blocksFor(addD(TODAY, 7)).base.find((b) => b.kind === 'gym')?.s).toBe('18:00');
    expect(placeDay(TODAY).find((x) => x.kind === 'gym')?.clash).toBeNull();
    expect(wk.planAt(cfg(), readDay, addD(TODAY, -1), 'g', fix, TODAY)).toMatchObject({ ok: false });
  });
  it('cardio sessions without a time get one around work and meals; they are ticks that count', () => {
    useDocs({}, (c) => {
      const r = saveCardio(c, { ...defaultCardio(MON), perWeek: 7 }, MON);
      if (r.ok) c.exercise = r.cfg.exercise;
      c.settings.work = { v: 1, mode: 'same', week: Array(7).fill(NINE) };
    });
    const list = placeDay(TODAY).filter((x) => x.kind === 'cardio');
    expect(list.length).toBeGreaterThan(0);
    for (const x of list) {
      expect(x.found).toBe(true);
      // Never during work, and a hard one never straight after a meal.
      expect(x.clash).toBeNull();
    }
    const c0 = dayCounts(TODAY),
      id = list[0]?.cardio?.id as string;
    // The one cardio tick (changes/exercise.ts tickCardio, used by Today, the Exercise tab and day pages).
    expect(exCh.tickCardio(TODAY, { id, act: 'run' }, { mins: 30 }).ok).toBe(true);
    const c1 = dayCounts(TODAY);
    expect(c1.sched.done).toBe(c0.sched.done + 1);
    expect(c1.total).toBe(c0.total);
    // A row on Today, ticked, at its planned time until "When did you go?".
    const row = dated.timeline(TODAY).find((x) => x.k === 'cardio' && x.id === id);
    expect(row).toMatchObject({ done: true, t: list[0]?.s });
    const w = wk.setWhen(cfg(), readDay, TODAY, { k: 'cardio', id }, '06:15', TODAY);
    if (!w.ok) throw new Error(w.problem);
    commit(w);
    expect(dated.timeline(TODAY).find((x) => x.k === 'cardio' && x.id === id)?.t).toBe('06:15');
    // Changing the minutes keeps when it was done.
    expect(exCh.tickCardio(TODAY, { id, act: 'run' }, { mins: 40 }).ok).toBe(true);
    expect(readDay(TODAY).cardio?.find((x) => x.id === id)).toMatchObject({ mins: 40, at: '06:15' });
    // A time given with the tick is stored; null clears it (the row goes back to its planned time).
    expect(exCh.tickCardio(TODAY, { id, act: 'run' }, { mins: 40, at: '07:05' }).ok).toBe(true);
    expect(dated.timeline(TODAY).find((x) => x.k === 'cardio' && x.id === id)?.t).toBe('07:05');
    expect(exCh.tickCardio(TODAY, { id, act: 'run' }, { mins: 40, at: null }).ok).toBe(true);
    expect(readDay(TODAY).cardio?.find((x) => x.id === id)?.at).toBeUndefined();
    expect(dated.timeline(TODAY).find((x) => x.k === 'cardio' && x.id === id)?.t).toBe(list[0]?.s);
  });
  it('workDay reads the day’s plan: the hours stored, or the weekly plan’s own Work blocks before them', () => {
    useDocs();
    expect(workDay(TODAY)).toMatchObject({ shift: { s: '09:00', e: '17:00' }, mode: 'blocks', stored: false });
    store(wk.saveWork(cfg(), SAME, TODAY));
    expect(workDay(TODAY)).toMatchObject({ shift: NINE, mode: 'same', stored: true });
  });
});

/* ----- Today's timeline: real times ----- */
type Screen = FunctionComponent;
let Today: Screen;
beforeAll(async () => {
  const m = (await import(
    /* @vite-ignore */ fileURLToPath(new URL('../../src/app/views/Today.tsx', import.meta.url))
  )) as Record<string, Screen>;
  Today = m.Today as Screen;
});
const html = (): string => renderToStaticMarkup(createElement(Today));
/** The row of the timeline that holds `text`: its time and its whole markup. */
function rowWith(h: string, text: string): string {
  const rows = h.split('<li class="row').filter((x) => x.includes(text));
  return rows[0] ?? '';
}
const timeOf = (row: string): string => /class="at num">([^<]*)</.exec(row)?.[1] ?? '';

describe('Today: plan = intention, log = what happened', () => {
  it('a workout started and finished in the app moves to its real start, with its real times', () => {
    useDocs();
    setUi({ date: TODAY, tab: 'today' });
    gym.train(TODAY, 'upper', '18:40');
    expect(readDay(TODAY).gym).toMatchObject({ choice: 'upper', s: '18:40' });
    let t = dated.timeline(TODAY).find((x) => x.k === 'block' && x.b.kind === 'gym');
    expect(t?.t).toBe('18:40');
    expect(rowWith(html(), 'Started 18:40')).toContain('18:40');
    gym.toggleGymDone(TODAY, '19:45');
    expect(readDay(TODAY).gym).toMatchObject({ done: true, s: '18:40', e: '19:45' });
    t = dated.timeline(TODAY).find((x) => x.k === 'block' && x.b.kind === 'gym');
    expect(t?.t).toBe('18:40');
    const row = rowWith(html(), '18:40–19:45');
    expect(row).toContain('1 h 5 min');
    expect(timeOf(row)).toBe('18:40');
    // No "moved from" clutter.
    expect(row).not.toMatch(/[Mm]oved/);
    // Not finished after all: the finish goes, the start stays; the same workout again keeps both.
    gym.toggleGymDone(TODAY);
    expect(readDay(TODAY).gym?.e).toBeUndefined();
    gym.train(TODAY, 'upper', '20:00');
    expect(readDay(TODAY).gym?.s).toBe('18:40');
  });
  it('the class is a tick: planned time until "When did you go?" moves it', () => {
    useDocs({ [TODAY]: { gym: { choice: 'pilates', done: true } } });
    setUi({ date: TODAY, tab: 'today' });
    expect(dated.timeline(TODAY).find((x) => x.k === 'block' && x.b.kind === 'gym')?.t).toBe('18:00');
    const r = wk.setWhen(cfg(), readDay, TODAY, { k: 'gym', mins: 60 }, '07:30', TODAY);
    if (!r.ok) throw new Error(r.problem);
    commit(r);
    expect(dated.timeline(TODAY).find((x) => x.k === 'block' && x.b.kind === 'gym')?.t).toBe('07:30');
    // A workout timed in the app keeps its own times.
    useDocs({ [TODAY]: { gym: { choice: 'upper', done: true, s: '18:40', e: '19:45' } } });
    expect(wk.setWhen(cfg(), readDay, TODAY, { k: 'gym', mins: 60 }, '07:30', TODAY)).toMatchObject({
      ok: false,
      reason: 'timed',
    });
  });
  it('a ticked block keeps its planned time until "When did you go?" gives it one; never ahead of the day', () => {
    useDocs({ [TODAY]: { t: { o: { m: 0, k: 'optional', l: 'Stretch' } } } });
    expect(dated.timeline(TODAY).find((x) => x.k === 'block' && x.b.id === 'o')?.t).toBe('22:00');
    const r = wk.setWhen(cfg(), readDay, TODAY, { k: 'tick', id: 'o', mins: 0 }, '06:50', TODAY);
    if (!r.ok) throw new Error(r.problem);
    commit(r);
    expect(readDay(TODAY).t?.o).toMatchObject({ s: '06:50', e: '07:20' });
    expect(dated.timeline(TODAY).find((x) => x.k === 'block' && x.b.id === 'o')?.t).toBe('06:50');
    expect(wk.setWhen(cfg(), readDay, addD(TODAY, 1), { k: 'tick', id: 'o', mins: 0 }, '06:50', TODAY).ok).toBe(false);
    // Study keeps the timer's and Log time's own times.
    useDocs({ [TODAY]: { t: { s: { m: 60, k: 'study', l: 'Study' } } } });
    expect(wk.setWhen(cfg(), readDay, TODAY, { k: 'tick', id: 's', mins: 60 }, '06:50', TODAY).ok).toBe(false);
  });
  it('a study block done with the timer sits at its real start and says "Studied 1 h · 20:00–21:00", never "left"', () => {
    useDocs({ [TODAY]: { t: { s: { m: 60, k: 'study', l: 'Study', s: '20:00', e: '21:00' } } } });
    setUi({ date: TODAY, tab: 'today' });
    expect(dated.timeline(TODAY).find((x) => x.k === 'block' && x.b.id === 's')?.t).toBe('20:00');
    const row = rowWith(html(), 'Studied 1 h · 20:00–21:00');
    expect(timeOf(row)).toBe('20:00');
    expect(html()).not.toMatch(/ left</);
  });
  it('ad-hoc study (Log time outside any block) is a row of its own at its real times', () => {
    useDocs();
    setUi({ date: TODAY, tab: 'today' });
    const o = studyCh.logStudy(TODAY, 45, '17:10');
    expect(o.ok).toBe(true);
    const x = dated.timeline(TODAY).find((i) => i.k === 'extra' && i.x.kind === 'study');
    expect(x?.t).toBe('17:10');
    const row = rowWith(html(), '17:10–17:55');
    expect(row).toContain('45 min');
    expect(row).not.toContain('Just today');
    expect(timeOf(row)).toBe('17:10');
  });
  it('meals have no clock time: they sit by part of the day (named only, 14 Dec), and a ticked one at the time it was had', () => {
    useDocs({
      [TODAY]: { meals: { lunch: { id: 'own', n: 'Bean chilli', kcal: 500, p: 25, done: true, at: '13:05' } } },
    });
    setUi({ date: TODAY, tab: 'today' });
    const h = html(),
      bf = rowWith(h, '>Breakfast</span>');
    expect(bf).toBeTruthy();
    expect(timeOf(bf)).toBe('');
    expect(timeOf(rowWith(h, '>Dinner</span>'))).toBe('');
    expect(h).toContain('>Snack</span>');
    expect(h).not.toContain('Breakfast · morning');
    // Today is a day plan (option A, 16 Dec): the meal's name and "Logged", at the time it was had; what was eaten is
    // on Diet.
    const lunch = rowWith(h, '>Lunch</span>');
    expect(lunch).toContain('Logged');
    expect(lunch).not.toContain('Bean chilli');
    expect(timeOf(lunch)).toBe('13:05');
    // The order: waking, breakfast, …, lunch at 13:05 among the timed rows, dinner after the gym's start.
    const keys = dated
      .timeline(TODAY)
      .map((i) => (i.k === 'meal' ? i.slot : i.k === 'block' || i.k === 'marker' ? i.b.label : i.k));
    expect(keys.indexOf('breakfast')).toBe(keys.indexOf('Wake up') + 1);
    expect(keys.indexOf('lunch')).toBeGreaterThan(keys.indexOf('Work'));
    expect(keys.indexOf('dinner')).toBeGreaterThan(keys.indexOf('Gym session'));
    // A meal's time can be changed (not cleared), and the row moves.
    const before = dated.timeline(TODAY).findIndex((i) => i.k === 'meal' && i.slot === 'lunch');
    expect(before).toBeGreaterThan(-1);
  });
  it('the work row comes from the hours, and Leave shows as a marker; Today shows Start work and Finish work', () => {
    useDocs({}, (c) => {
      c.settings.work = { ...SAME, once: { [TODAY]: { k: 'leave' } } };
    });
    setUi({ date: TODAY, tab: 'today' });
    const h = html();
    expect(h).toContain('On leave');
    expect(dated.blocksFor(TODAY).base.some((b) => b.label === 'Work')).toBe(false);
    setUi({ date: addD(TODAY, 1), tab: 'today' });
    // Option A (16 Dec): two lines, at the start and the end, with nothing to open on Today.
    const h2 = html();
    expect(timeOf(rowWith(h2, '>Start work</span>'))).toBe('09:00');
    expect(timeOf(rowWith(h2, '>Finish work</span>'))).toBe('17:30');
    expect(rowWith(h2, '>Start work</span>')).not.toContain('<button');
  });
});

describe('the new fields are cleaned', () => {
  it('keeps a workout’s real times, a cardio session’s time and one day’s times; drops junk', () => {
    const d = cleanDay({
      gym: { choice: 'upper', done: true, s: '18:40', e: '19:45' },
      cardio: [
        { id: 's1', act: 'run', at: '06:15' },
        { id: 's2', act: 'run', at: '6:15' },
      ],
      at: { g: { s: '19:30', e: '20:30' }, bad: { s: '19:30', e: '19:30' }, __proto__: { s: '01:00', e: '02:00' } },
    } as unknown as Day);
    expect(d.gym).toMatchObject({ s: '18:40', e: '19:45' });
    expect(d.cardio?.[0]?.at).toBe('06:15');
    expect(d.cardio?.[1]?.at).toBeUndefined();
    expect(d.at).toEqual({ g: { s: '19:30', e: '20:30' } });
    expect(cleanDay({ gym: { choice: 'upper', e: '19:45' } }).gym).toEqual({ choice: 'upper' });
  });
  it('history keeps the hours as they were, null for not stored yet', () => {
    useDocs();
    const before = structuredClone(cfg());
    const next = structuredClone(before);
    next.settings.work = SAME;
    const h = withHistory(before, next, TODAY) as Cfg & {
      history?: { changes: { before: { settings?: { work?: unknown } } }[] };
    };
    expect(h.history?.changes.at(-1)?.before.settings?.work).toBeNull();
    const c = cleanCfg(h) as Cfg & { history?: { changes: { before: { settings?: { work?: unknown } } }[] } };
    expect(c.history?.changes.at(-1)?.before.settings?.work).toBeNull();
    expect(c.settings.work).toEqual(SAME);
  });
});
