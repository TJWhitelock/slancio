// Fine-comb audit 30 Dec, M1: the hero said "Nothing else is timed today" with a timed run still to come. A cardio
// session with a time that day can be the hero's Now or Next; one at no time stays in Any time today and never is.
// Made-up data only; the clock is pinned.
import { fileURLToPath } from 'node:url';
import { createElement, type FunctionComponent } from 'react';
import { renderToStaticMarkup } from 'react-dom/server';
import { afterEach, beforeAll, beforeEach, describe, expect, it, vi } from 'vitest';
import { cfg, putDay, putPlan, readDay } from '../../src/app/lib/docs.ts';
import { cardioWeekOf } from '../../src/app/lib/exercise.ts';
import { setUi } from '../../src/app/lib/ui.ts';
import { defaultCardio } from '../../src/shared/model/cardio.ts';
import { addD } from '../../src/shared/model/dates.ts';
import { saveCardio } from '../../src/shared/model/exerciseplan.ts';
import type { Day } from '../../src/shared/model/types.ts';
import { MON, useDocs } from '../fixtures.ts';

const DAY = addD(MON, 28); // a Monday
type Screen = FunctionComponent<Record<string, unknown>>;
const S: Record<string, Screen> = {};
let subjectOf: (d: string, rec: Day, hhmm: string) => unknown;
let subjectKey: (s: unknown) => string | null;
beforeAll(async () => {
  const load = async (file: string): Promise<Record<string, unknown>> =>
    (await import(/* @vite-ignore */ fileURLToPath(new URL(`../../src/app/${file}`, import.meta.url)))) as Record<
      string,
      unknown
    >;
  const today = await load('views/Today.tsx'),
    hero = await load('views/today/Hero.tsx');
  S.Today = today.Today as Screen;
  subjectOf = hero.subjectOf as typeof subjectOf;
  subjectKey = hero.subjectKey as typeof subjectKey;
});
const html = (name: string, props: Record<string, unknown> = {}): string =>
  renderToStaticMarkup(createElement(S[name] as Screen, props));
const at = (d: string, hhmm: string): void => {
  vi.setSystemTime(new Date(`${d}T${hhmm}:00`));
  setUi({ date: d, tab: 'today' });
};
/** The hero card alone. */
const hero = (): string => {
  const h = html('Today'),
    i = h.indexOf('todayhero');
  return h.slice(i, h.indexOf('</section>', i));
};
beforeEach(() => {
  vi.useFakeTimers({ toFake: ['Date'] });
});
afterEach(() => vi.useRealTimers());

/** The fixture's Monday (wake 07:00, gym 18:00, study 19:30) and a run every day, at `runAt` or at no time. */
function useRunDays(runAt?: string): string {
  useDocs({}, (c) => {
    c.settings.track = { ...c.settings.track, habits: false, food: 'off', weight: false };
    c.schedule[1] = (c.schedule[1] ?? []).filter((b) => b.id !== 'a');
  });
  const r = saveCardio(
    cfg(),
    { ...defaultCardio(MON), acts: ['run'], perWeek: 7, ...(runAt ? { at: runAt } : {}) },
    MON,
  );
  if (!r.ok) throw new Error(r.problem);
  putPlan(r.cfg);
  return (cardioWeekOf(DAY)?.sessions ?? []).find((s) => s.date === DAY)?.id as string;
}

describe('M1: a timed run can be the hero’s Next', () => {
  it('06:30 with the run at 07:00 and the gym at 18:00: Next · 07:00, the run; never "Nothing else is timed today"', () => {
    const id = useRunDays('07:00');
    at(DAY, '06:30');
    const h = hero();
    expect(h).toContain('Next · 07:00');
    expect(h).toContain('Easy run');
    expect(h).not.toContain('Nothing else is timed today');
    expect(subjectKey(subjectOf(DAY, readDay(DAY), '06:30'))).toBe(`c${id}`);
  });
  it('during the run: Now, with Mark as done; once it is over unticked, Still open, as a gym or study block is', () => {
    const id = useRunDays('07:00');
    at(DAY, '07:10');
    const now = hero();
    expect(now).toMatch(/Now · 07:00–07:\d\d/);
    expect(now).toContain('Mark as done');
    at(DAY, '08:30');
    const open = hero();
    expect(open).toContain('Still open · 07:00');
    expect(open).toContain('Easy run');
    expect(open).toContain('Mark as done');
    expect(subjectKey(subjectOf(DAY, readDay(DAY), '08:30'))).toBe(`c${id}`);
    // Ticked, it goes, and the gym is next.
    putDay(DAY, { ...readDay(DAY), cardio: [{ id, act: 'run', mins: 30, at: '07:00' }] });
    expect(hero()).toContain('Next · 18:00');
  });
  it('ticked, it is no longer the subject', () => {
    const id = useRunDays('07:00');
    putDay(DAY, { ...readDay(DAY), cardio: [{ id, act: 'run', mins: 30, at: '06:40' }] });
    at(DAY, '06:50');
    expect(hero()).not.toContain('Easy run');
    expect(hero()).toContain('Next · 18:00');
  });
  it('at no time: it stays in Any time today and is never Next', () => {
    useRunDays();
    at(DAY, '06:30');
    const h = hero();
    expect(h).toContain('Next · 18:00');
    expect(h).not.toContain('Easy run');
  });
});

describe('Persona round 2, item 9: the headline when nothing on the day has a time', () => {
  /** Monday with only reminders left in its schedule, and a run every day at no time. */
  const untimed = (): void => {
    useDocs({}, (c) => {
      c.settings.track = { ...c.settings.track, habits: false, food: 'off', weight: false };
      c.schedule[1] = (c.schedule[1] ?? []).filter((b) => b.kind === 'note' || b.kind === 'free');
    });
    const r = saveCardio(cfg(), { ...defaultCardio(MON), acts: ['run'], perWeek: 7 }, MON);
    if (!r.ok) throw new Error(r.problem);
    putPlan(r.cfg);
  };
  it('a run at no time and nothing timed: not "Nothing else is timed today"', () => {
    untimed();
    at(DAY, '09:00');
    const h = hero();
    expect(h).not.toContain('Nothing else is timed today');
    expect(h).toContain('Nothing at a set time today');
  });
  it('with a timed workout done earlier, "Nothing else is timed today" still fits', () => {
    useRunDays();
    at(DAY, '22:30');
    putDay(DAY, {
      ...readDay(DAY),
      gym: { choice: 'A', s: '18:00', done: true } as Day['gym'],
      t: {
        s: { m: 90, k: 'study', l: 'Study', s: '19:30' },
        o: { m: 0, k: 'optional', l: 'Stretch', s: '22:00' },
      },
    });
    const h = hero();
    expect(h).toContain('Nothing else is timed today');
    expect(h).not.toContain('Nothing at a set time today');
  });
});

describe('Persona round 2, item 10: no 0 of 0 ring on a day with nothing planned', () => {
  const bare = (): void =>
    useDocs({}, (c) => {
      c.settings.track = { ...c.settings.track, habits: false, food: 'off', weight: false };
      c.schedule[1] = (c.schedule[1] ?? []).filter((b) => b.kind === 'note' || b.kind === 'free');
    });
  it('nothing to count: "Nothing planned today" and no ring button', () => {
    bare();
    at(DAY, '09:00');
    const h = hero();
    expect(h).toContain('Nothing planned today');
    expect(h).not.toContain('ringbtn');
    expect(h).not.toContain('0 of 0');
  });
  it('something to count: the ring is there', () => {
    useRunDays();
    at(DAY, '09:00');
    expect(hero()).toContain('ringbtn');
  });
});
