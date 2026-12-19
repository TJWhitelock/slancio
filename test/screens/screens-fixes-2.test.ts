// Screens review r1 fixes: weekly work hours keep the week that fills in this one (S1), an older app keeps
// settings.setup.food (S2), older apps keep L3's real times on days (S3), sync keeps a newer version's work hours (S7),
// the cardio sheet's time is the actual time (S6) and the Exercise tab shows it (R2). Made-up data only.
import { fileURLToPath } from 'node:url';
import { createElement, type FunctionComponent } from 'react';
import { renderToStaticMarkup } from 'react-dom/server';
import { afterEach, beforeAll, describe, expect, it, vi } from 'vitest';
import * as A from '../../src/app/lib/actions.ts';
import { commit } from '../../src/app/lib/changes/dated.ts';
import { cfg, readDay } from '../../src/app/lib/docs.ts';
import * as dated from '../../src/app/lib/dated.ts';
import { placeDay } from '../../src/app/lib/planner.ts';
import { errMsg, setUi } from '../../src/app/lib/ui.ts';
import * as wk from '../../src/app/lib/workplan.ts';
import { carrySave } from '../../src/shared/model/carry.ts';
import { defaultCardio } from '../../src/shared/model/cardio.ts';
import { addD, wkStart } from '../../src/shared/model/dates.ts';
import { saveCardio } from '../../src/shared/model/exerciseplan.ts';
import { mergePlan } from '../../src/shared/model/merge.ts';
import type { Cfg, Day } from '../../src/shared/model/types.ts';
import { cleanCfg } from '../../src/shared/model/validate.ts';
import { patternShift, tidyWork, type WorkHours, type WorkWeek } from '../../src/shared/model/work.ts';
import { MON, useDocs } from '../fixtures.ts';

const NINE = { s: '09:00', e: '17:30' },
  LATE = { s: '14:00', e: '22:00' };
const week = (mon: (typeof NINE | null)[]): WorkWeek => [mon[6] ?? null, ...mon.slice(0, 6)];
const BASE = week([NINE, NINE, NINE, NINE, NINE, null, null]);
const LATEWK = week([LATE, LATE, LATE, LATE, LATE, null, null]);
const TODAY = '2026-12-09'; // a Wednesday

afterEach(() => {
  vi.useRealTimers();
});

describe('S1: "changes every week" keeps the week that fills in this one when a later week is set', () => {
  it('tidyWork keeps the latest week set before the weeks it keeps', () => {
    // Late shifts set six weeks ago and filled in since; next week is now set to nine-to-five-thirty.
    const A = addD(wkStart(TODAY), -42),
      NEXT = addD(wkStart(TODAY), 7);
    const w: WorkHours = { v: 1, mode: 'weekly', week: BASE, weeks: { [A]: LATEWK } };
    expect(patternShift(w, TODAY)).toEqual(LATE);
    const after = tidyWork({ ...w, weeks: { ...w.weeks, [NEXT]: BASE } }, TODAY);
    expect(patternShift(after, TODAY)).toEqual(LATE);
    expect(patternShift(after, addD(TODAY, 1))).toEqual(LATE);
    expect(patternShift(after, NEXT)).toEqual(NINE);
  });
  it('weeks older than that one still go', () => {
    const OLD = addD(wkStart(TODAY), -70),
      A = addD(wkStart(TODAY), -42),
      NEXT = addD(wkStart(TODAY), 7);
    const after = tidyWork(
      { v: 1, mode: 'weekly', week: BASE, weeks: { [OLD]: BASE, [A]: LATEWK, [NEXT]: BASE } },
      TODAY,
    );
    expect(Object.keys(after.weeks ?? {}).sort()).toEqual([A, NEXT]);
  });
  it('end to end: setting next week in Plan week leaves today’s work hours alone', () => {
    vi.useFakeTimers({ toFake: ['Date'] });
    vi.setSystemTime(new Date(`${TODAY}T10:00:00`));
    useDocs();
    const A = addD(wkStart(TODAY), -42);
    const r1 = wk.saveWork(cfg(), { v: 1, mode: 'weekly', week: BASE, weeks: { [A]: LATEWK } }, A);
    if (!r1.ok) throw new Error(r1.problem);
    commit(r1);
    const work = (d: string) => dated.blocksFor(d).base.find((b) => b.label === 'Work');
    expect(work(TODAY)).toMatchObject(LATE);
    const r2 = wk.setWorkWeek(cfg(), addD(wkStart(TODAY), 7), BASE, TODAY);
    if (!r2.ok) throw new Error(r2.problem);
    commit(r2);
    expect(work(TODAY)).toMatchObject(LATE);
    expect(work(addD(TODAY, 2))).toMatchObject(LATE);
    expect(work(addD(wkStart(TODAY), 7))).toMatchObject(NINE);
  });
});

describe('S2: an older app’s save keeps settings.setup.food', () => {
  const stored = (): Cfg => {
    useDocs({}, (c) => {
      c.settings.setup = { todo: [], planner: true, nudge: true, food: 'mfp' } as never;
      c.settings.track.food = 'off';
    });
    return cleanCfg(structuredClone(cfg()));
  };
  it('a format 7 save (no setup.food) keeps the stored one', () => {
    const st = stored();
    expect((st.settings.setup as { food?: string }).food).toBe('mfp');
    const old = structuredClone(st);
    old.settings.setup = { todo: [], planner: true, nudge: true };
    const back = carrySave('cfg', old, st, 7, TODAY) as Cfg;
    expect((back.settings.setup as { food?: string }).food).toBe('mfp');
    expect(back.settings.setup?.planner).toBe(true);
  });
  it('a format 8 save is taken as it is (food cleared stays cleared)', () => {
    const st = stored();
    const now = structuredClone(st);
    now.settings.setup = { todo: [], planner: true, nudge: true };
    const back = carrySave('cfg', now, st, 8, TODAY) as Cfg;
    expect((back.settings.setup as { food?: string }).food).toBeUndefined();
  });
});

describe('S3: older apps keep L3’s real workout times, cardio times and one-day time changes', () => {
  const stored = {
    '2026-12-08': {
      gym: { choice: 'a', done: true, s: '18:20', e: '19:10' },
      cardio: [{ id: 'c1', act: 'run', at: '07:15', mins: 30 }],
      at: { g: { s: '11:00', e: '12:00' } },
    },
  };
  for (const fmt of [0, 4, 5, 6, 7]) {
    it(`a format ${fmt} month save keeps all three`, () => {
      const inc: Record<string, unknown> = {
        '2026-12-08':
          fmt >= 4
            ? { gym: { choice: 'a', done: true }, cardio: [{ id: 'c1', act: 'run', mins: 30 }] }
            : { gym: { choice: 'a', done: true } },
      };
      const out = carrySave('m-2026-12', inc, stored, fmt, TODAY) as Record<string, Day>;
      expect(out['2026-12-08']).toEqual(stored['2026-12-08']);
    });
  }
});

describe('S7: sync never saves over a newer version’s work hours', () => {
  it('mergePlan keeps the other device’s newer (v2) hours', () => {
    useDocs({}, (c) => {
      c.settings.work = { v: 1, mode: 'same', week: BASE };
    });
    const mine = cleanCfg(structuredClone(cfg()));
    useDocs({}, (c) => {
      c.settings.work = { v: 2, later: true } as never;
    });
    const theirs = cleanCfg(structuredClone(cfg()));
    expect((theirs.settings.work as { v: number }).v).toBe(2);
    expect((mergePlan(mine, theirs, TODAY).settings.work as { v: number }).v).toBe(2);
  });
  it('two v1 devices still merge as before (this phone’s hours kept)', () => {
    useDocs({}, (c) => {
      c.settings.work = { v: 1, mode: 'same', week: BASE };
    });
    const mine = cleanCfg(structuredClone(cfg()));
    useDocs({}, (c) => {
      c.settings.work = { v: 1, mode: 'same', week: LATEWK };
    });
    const theirs = cleanCfg(structuredClone(cfg()));
    expect(mergePlan(mine, theirs, TODAY).settings.work).toEqual(mine.settings.work);
  });
});

type Screen = FunctionComponent<Record<string, unknown>>;
const S: Record<string, Screen> = {};
beforeAll(async () => {
  const load = async (file: string, name: string): Promise<void> => {
    const m = (await import(
      /* @vite-ignore */ fileURLToPath(new URL(`../../src/app/${file}`, import.meta.url))
    )) as Record<string, Screen>;
    S[name] = m[name] as Screen;
  };
  await load('components/sheets/cardio.tsx', 'CardioLogSheet');
  await load('views/train/Cardio.tsx', 'CardioTicks');
});
const html = (name: string, props: Record<string, unknown> = {}): string =>
  renderToStaticMarkup(createElement(S[name] as Screen, props));

describe('S6: the cardio sheet’s "When did you go?" is what happened, never the plan', () => {
  // A cardio session every day around nine-to-five-thirty work; the clock at 08:00 on a weekday.
  const DAY = addD(MON, 30);
  const setUp = (hhmm = '08:00'): { id: string; s: string } => {
    vi.useFakeTimers({ toFake: ['Date'] });
    vi.setSystemTime(new Date(`${DAY}T${hhmm}:00`));
    useDocs({}, (c) => {
      const r = saveCardio(c, { ...defaultCardio(MON), perWeek: 7 }, MON);
      if (r.ok) c.exercise = r.cfg.exercise;
      c.settings.work = { v: 1, mode: 'same', week: Array(7).fill(NINE) };
    });
    setUi({ date: DAY });
    const x = placeDay(DAY).find((p) => p.kind === 'cardio' && p.found);
    if (!x?.cardio) throw new Error('no cardio placed');
    return { id: x.cardio.id, s: x.s };
  };
  it('the time starts not set, with the planned time only as a hint', () => {
    const { id, s } = setUp();
    // Running batch 1: a planned session not yet logged offers "Done as planned" and "Did part of it" first.
    const first = html('CardioLogSheet', { d: DAY, id });
    expect(first).toContain('Done as planned');
    expect(first).toContain('Did part of it');
    expect(A.logCardio(DAY, { id, act: 'run' }, { mins: 30, km: null, at: null })).toBe(true);
    const h = html('CardioLogSheet', { d: DAY, id });
    expect(h).toMatch(/class="pickbtn unset"[^>]*>.*?Not set/);
    expect(h).toContain(`Planned for ${s}`);
    expect(h).not.toMatch(new RegExp(`class="pickbtn"[^>]*><span class="num">${s}<`));
  });
  it('a time already logged is shown in the field', () => {
    const { id } = setUp();
    expect(A.logCardio(DAY, { id, act: 'run' }, { mins: 30, km: null, at: '06:40' })).toBe(true);
    expect(html('CardioLogSheet', { d: DAY, id })).toMatch(/class="pickbtn"[^>]*><span class="num">06:40</);
  });
  it('Save without a time stores none: the row stays at its planned time on Today', () => {
    const { id, s } = setUp();
    expect(A.logCardio(DAY, { id, act: 'run' }, { mins: 30, km: null, at: null })).toBe(true);
    expect(readDay(DAY).cardio?.find((x) => x.id === id)).not.toHaveProperty('at');
    expect(dated.timeline(DAY).find((x) => x.k === 'cardio' && x.id === id)).toMatchObject({ done: true, t: s });
  });
  it('a time later than now is refused today, as Log time does; earlier ones and days gone by are fine', () => {
    const { id } = setUp();
    expect(A.logCardio(DAY, { id, act: 'run' }, { mins: 30, km: null, at: '09:00' })).toBe(false);
    expect(errMsg).toBe('That’s after now. Pick an earlier time.');
    expect(readDay(DAY).cardio).toBeUndefined();
    expect(A.logCardio(DAY, { id, act: 'run' }, { mins: 30, km: null, at: '08:00' })).toBe(true);
    expect(readDay(DAY).cardio?.[0]).toMatchObject({ at: '08:00' });
    const y = addD(DAY, -1);
    expect(A.logCardio(y, { id: 'y1', act: 'run' }, { mins: 30, km: null, at: '21:30' })).toBe(true);
  });
  it('"When did you go?" on a day page refuses a time later than now today too', () => {
    const { id } = setUp();
    expect(A.logCardio(DAY, { id, act: 'run' }, { mins: 30, km: null, at: null })).toBe(true);
    const late = wk.setWhen(cfg(), readDay, DAY, { k: 'cardio', id }, '09:00', DAY);
    expect(late).toMatchObject({ ok: false, problem: 'That’s after now. Pick an earlier time.' });
    const r = wk.setWhen(cfg(), readDay, DAY, { k: 'cardio', id }, '07:00', DAY);
    if (!r.ok) throw new Error(r.problem);
    commit(r);
    expect(readDay(DAY).cardio?.find((x) => x.id === id)).toMatchObject({ at: '07:00' });
    // A day gone by takes any time.
    expect(wk.setWhen(cfg(), readDay, DAY, { k: 'cardio', id }, '21:00', addD(DAY, 1)).ok).toBe(true);
  });
});

describe('R2: the Exercise tab’s cardio rows show when a ticked session was done, never the plan’s time', () => {
  it('the logged time beside the minutes once ticked; nothing from the Planner before', () => {
    vi.useFakeTimers({ toFake: ['Date'] });
    const DAY = addD(MON, 30);
    vi.setSystemTime(new Date(`${DAY}T12:00:00`));
    useDocs({}, (c) => {
      const r = saveCardio(c, { ...defaultCardio(MON), perWeek: 7 }, MON);
      if (r.ok) c.exercise = r.cfg.exercise;
      c.settings.work = { v: 1, mode: 'same', week: Array(7).fill(NINE) };
    });
    setUi({ date: DAY });
    const x = placeDay(DAY).find((p) => p.kind === 'cardio' && p.found);
    if (!x?.cardio) throw new Error('no cardio placed');
    const row = (): string =>
      html('CardioTicks', { d: DAY })
        .split('<li')
        .find((r) => r.includes('aria-pressed')) ?? '';
    expect(row()).not.toContain(x.s);
    expect(A.logCardio(DAY, { id: x.cardio.id, act: 'run' }, { mins: 30, km: 5, at: '07:15' })).toBe(true);
    expect(html('CardioTicks', { d: DAY })).toContain('30 min, 5 km, at 07:15');
    expect(A.logCardio(DAY, { id: x.cardio.id, act: 'run' }, { mins: 30, km: 5, at: null })).toBe(true);
    const h = html('CardioTicks', { d: DAY });
    expect(h).toContain('30 min, 5 km');
    expect(h).not.toContain('at 07:15');
    expect(h).not.toContain(x.s);
  });
});
