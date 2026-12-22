// Race plans 6b, the independent review's findings: a finished marathon's 195 isn't kept by the next plan; the goal
// sheet keeps a typed longest session unless the activity changes, waits for running only on run plans and drops a
// run plan's lighter weeks on a ride; a walk-break finish plan stays without hard sessions with its breaks switched
// off; ride and swim plans speak of the event and their sessions, never the race or runs; the no-running gate keeps
// a ride or swim goal; Steps in hard sessions only with a hard session, in every kind of week. Clock pinned; made-up
// data only.
import { fileURLToPath } from 'node:url';
import { createElement, type FunctionComponent } from 'react';
import { renderToStaticMarkup } from 'react-dom/server';
import { afterEach, beforeAll, describe, expect, it, vi } from 'vitest';
import { hardSteps } from '../../src/app/lib/cardiowords.ts';
import { cfg } from '../../src/app/lib/docs.ts';
import { cardioWanted, NO_GATES } from '../../src/app/lib/health.ts';
import { isLegLift, legsOutLine } from '../../src/app/lib/plan.ts';
import { setUi } from '../../src/app/lib/ui.ts';
import { type CardioPlan, defaultCardio, weekPlan } from '../../src/shared/model/cardio.ts';
import { addD, today, wkStart } from '../../src/shared/model/dates.ts';
import { chooseSplit, exerciseOf, saveCardio } from '../../src/shared/model/exerciseplan.ts';
import {
  buildGoal,
  cleanGoal,
  fromOnPick,
  type Goal,
  goalCarry,
  goalStart,
  goalTop,
  type RecentTime,
  recentWords,
  walkFinish,
  walkFlip,
  walksOn,
} from '../../src/shared/model/goalplan.ts';
import { gymDayOptions } from '../../src/shared/model/gymdays.ts';
import type { CardioLog, Cfg } from '../../src/shared/model/types.ts';
import { useDocs as setDocs } from '../fixtures.ts';

type Screen = FunctionComponent<Record<string, unknown>>;
const S: Record<string, Screen> = {};
const load = async (file: string, name: string): Promise<void> => {
  const m = (await import(
    /* @vite-ignore */ fileURLToPath(new URL(`../../src/app/${file}`, import.meta.url))
  )) as Record<string, Screen>;
  S[name] = m[name] as Screen;
};
beforeAll(async () => {
  await load('views/train/Cardio.tsx', 'CardioPlanPage');
  await load('views/train/Cardio.tsx', 'plannedTitle');
  await load('components/sheets/goal.tsx', 'GoalSheet');
  await load('components/sheets/own.tsx', 'RaceAddSheet');
  await load('components/sheets/cardio.tsx', 'CardioLogSheet');
});
const html = (name: string, props: Record<string, unknown> = {}): string =>
  renderToStaticMarkup(createElement(S[name] as Screen, props));
const text = (h: string): string =>
  h
    .replace(/<[^>]+>/g, ' ')
    .replace(/&#x27;/g, "'")
    .replace(/&amp;/g, '&')
    .replace(/\s+/g, ' ');
const ok = (r: { ok: true; cfg: Cfg } | { ok: false; problem: string }): Cfg => {
  if (!r.ok) throw new Error(r.problem);
  return r.cfg;
};
afterEach(() => vi.useRealTimers());

/** Wednesday 13 May 2026, 10:00. */
const T = '2026-05-13';
const pin = (d = T): void => {
  vi.useFakeTimers({ toFake: ['Date'] });
  vi.setSystemTime(new Date(`${d}T10:00:00`));
  setUi({ date: d, sheet: null });
};

describe('a finished marathon plan, then Train for something else', () => {
  const OLD: Pick<Goal, 'dist' | 'top' | 'date'> = { dist: 'marathon', date: addD(T, -20) };
  it('the next marathon plan is new: 210 minutes, not the old plan’s 195', () => {
    expect(goalTop(OLD, 'marathon', null, T)).toBe(210);
    expect(goalTop({ ...OLD, top: 200 }, 'marathon', null, T)).toBe(210);
    // A plan still running keeps what it had, dated or not; race day itself isn't finished.
    expect(goalTop({ ...OLD, date: addD(T, 30) }, 'marathon', null, T)).toBeUndefined();
    expect(goalTop({ ...OLD, date: T, top: 200 }, 'marathon', null, T)).toBe(200);
    expect(goalTop({ dist: 'marathon' }, 'marathon', null, T)).toBeUndefined();
  });
});

describe('Train for something: the answers kept', () => {
  const longest = (a: string): number | null => ({ run: 50, cycle: 90, swim: 800 })[a] ?? null;
  it('a longest run typed before the distance is picked stays; another distance in the same activity keeps it', () => {
    expect(fromOnPick(null, 'half', '65', undefined, longest)).toBe('65');
    expect(fromOnPick('half', 'marathon', '65', undefined, longest)).toBe('65');
    expect(fromOnPick('ride50', 'ride100', '120', undefined, longest)).toBe('120');
  });
  it('another activity asks its own: the plan’s, or from its logs, or blank', () => {
    expect(fromOnPick('half', 'ride100', '65', undefined, longest)).toBe('90');
    expect(fromOnPick(null, 'swim1500', '65', undefined, longest)).toBe('800');
    expect(fromOnPick('ride50', 'half', '120', undefined, () => null)).toBe('');
    const cur: Pick<Goal, 'dist' | 'from'> = { dist: 'ride100', from: 150 };
    expect(fromOnPick('half', 'ride160', '65', cur, longest)).toBe('150');
  });
  it('running that starts later moves a run plan only', () => {
    const later = addD(T, 12);
    expect(goalStart(T, later, 'half')).toBe(wkStart(later));
    expect(goalStart(T, later, 'ride100')).toBe(wkStart(T));
    expect(goalStart(T, later, 'swim1500')).toBe(wkStart(T));
  });
  it('a run plan’s lighter weeks, walk breaks and pick-ups don’t go onto a ride plan; its gym days do', () => {
    const cur: Goal = {
      dist: 'half',
      date: addD(T, 90),
      days: [2, 4, 6],
      longDay: 6,
      from: 60,
      start: wkStart(T),
      lighter: { [wkStart(T)]: 2 },
      wr: [4, 1],
      pickups: true,
      gym: { n: 2 },
      later: ['w1:squat'],
    };
    expect(goalCarry(cur, 'ride100')).toEqual({ gym: { n: 2 }, later: ['w1:squat'] });
    expect(goalCarry(cur, 'marathon')).toEqual({
      pickups: true,
      wr: [4, 1],
      gym: { n: 2 },
      later: ['w1:squat'],
      lighter: { [wkStart(T)]: 2 },
    });
    expect(goalCarry(undefined, 'half')).toEqual({});
  });
});

describe('a walk-break finish plan with its walk breaks switched off', () => {
  const W: Goal = { dist: 'half', date: addD(T, 70), days: [2, 4, 6], longDay: 6, from: 60, start: wkStart(T) };
  it('no tempo comes in: the plan was built walk-first', () => {
    const plan = { ...W, walk: true as const };
    expect(buildGoal(plan).weeks.some((w) => w.hard)).toBe(false);
    const off = walkFlip(plan);
    expect(walksOn(off)).toBe(false);
    expect(buildGoal(off).weeks.some((w) => w.hard)).toBe(false);
    expect(cleanGoal(off)).toEqual(off);
    // On again: walk breaks at 9 and 1, still no hard session.
    const on = walkFlip(off);
    expect(walksOn(on)).toBe(true);
    expect(on.wrOff).toBeUndefined();
    expect(buildGoal(on).weeks.some((w) => w.hard)).toBe(false);
  });
  it('an ordinary plan switches walk breaks as before, its hard sessions as they were', () => {
    const on = walkFlip(W);
    expect(on.wr).toEqual([9, 1]);
    expect(walkFlip(on)).toEqual(W);
    // The off marker only means something on a walk-break finish plan.
    expect(cleanGoal({ ...W, wrOff: true })?.wrOff).toBeUndefined();
  });
});

describe('a walk-break finish plan with its breaks off, changed and the walk-break finish picked again', () => {
  const W: Goal = { dist: 'half', date: addD(T, 70), days: [2, 4, 6], longDay: 6, from: 60, start: wkStart(T) };
  const off = walkFlip({ ...W, walk: true });
  // What the sheet builds: the answers, with what the plan being changed carries (goalCarry keeps `wrOff`).
  const built: Goal = { ...W, ...goalCarry(off, 'half') };
  it('picked again: walk breaks back on, at 9 and 1', () => {
    expect(built.wrOff).toBe(true);
    const g = walkFinish(built, true);
    expect(g.walk).toBe(true);
    expect(g.wrOff).toBeUndefined();
    expect(walksOn(g)).toBe(true);
    expect(cleanGoal(g)).toEqual(g);
  });
  it('saved again untouched: its walk breaks stay off', () => {
    const g = walkFinish(built, false);
    expect(g).toEqual({ ...W, walk: true, wrOff: true });
    expect(walksOn(g)).toBe(false);
  });
});

/** A person on Push, pull, legs with a `dist` goal `days` from today (a Wednesday), as 6a's near-the-race tests. */
function near(dist: Goal['dist'], days: number): string {
  pin();
  const t = today();
  let legs = '';
  setDocs({}, (c) => {
    for (const d of [0, 1, 2, 3, 4, 5, 6]) {
      c.schedule[d] = (c.schedule[d] ?? []).filter((b) => b.kind !== 'gym');
      if ([1, 3, 4].includes(d))
        c.schedule[d] = [...(c.schedule[d] ?? []), { id: `g${d}`, s: '18:00', e: '19:00', label: 'Gym', kind: 'gym' }];
    }
    let x = ok(chooseSplit(c, { id: 'ppl3', weekdays: [1, 3, 4], level: 'some' }, addD(t, -60)));
    const g: Goal = {
      dist,
      date: addD(t, days),
      days: [2, 5, 6],
      longDay: 6,
      from: dist.startsWith('swim') ? 1000 : 120,
      start: wkStart(addD(t, -60)),
    };
    x = ok(saveCardio(x, { ...defaultCardio(t), own: true, goal: g }, addD(t, -60)));
    Object.assign(c, x);
    legs = Object.keys(x.workouts).find((k) => x.workouts[k]?.items.some((e) => isLegLift(e.id))) ?? '';
  });
  return legs;
}

describe('ride and swim plans speak of the event, run plans of the race', () => {
  it('the last leg session, the line on Next up and the add-after sheet', () => {
    for (const [dist, word] of [
      ['ride160', 'event'],
      ['swim3800', 'event'],
      ['marathon', 'race'],
    ] as const) {
      const legs = near(dist, 12),
        page = text(html('CardioPlanPage'));
      expect(page).toContain(`Last leg session before your ${word}:`);
      const sh = { k: 'raceAdd', workout: legs, i: 0, edit: { n: 'Back squat' } },
        add = text(html('RaceAddSheet', { sh }));
      expect(add).toContain(`Your ${word} is on`);
      expect(add).toContain(`“Add after the ${word}” puts it in your workouts from`);
      expect(add).toContain(`Add after the ${word} Add now`);
      near(dist, 2);
      expect(legsOutLine(legs, today())).toBe(`Leg lifts are left out until after your ${word}.`);
      if (word === 'event') expect(`${page} ${add}`).not.toMatch(/\brace\b/i);
    }
    near('ride100', 40);
    expect(legsOutLine(Object.keys(cfg().workouts)[0] ?? '', today())).toBeNull();
  });
  it('Gym days during this plan: round your sessions, never runs, on a ride plan', () => {
    near('ride100', 60);
    const g = exerciseOf(cfg()).plan?.cardio?.goal ?? null;
    const goal = { ...(g as Goal), start: wkStart(today()), date: addD(today(), 90) };
    const lines = gymDayOptions(cfg(), goal, today()).map((o) => o.line);
    expect(lines.length).toBeGreaterThan(0);
    for (const l of lines) expect(l).not.toMatch(/\bruns?\b/);
    expect(lines.some((l) => /sessions?\b/.test(l))).toBe(true);
    const run = gymDayOptions(cfg(), { ...goal, dist: 'half', from: 60 }, today()).map((o) => o.line);
    expect(run.some((l) => /\bruns?\b/.test(l))).toBe(true);
  });
  it('the event’s day is Event day on a ride or swim plan', () => {
    const title = S.plannedTitle as unknown as (s: object, own: boolean) => string;
    expect(title({ id: 'race', act: 'cycle', type: 'long' }, false)).toBe('Event day');
    expect(title({ id: 'race', act: 'swim', type: 'long' }, false)).toBe('Event day');
    expect(title({ id: 'race', act: 'run', type: 'long' }, false)).toBe('Race day');
  });
  it('Line up your gym easier weeks: the same as the rides', () => {
    near('ride100', 60);
    const t = text(html('GoalSheet'));
    expect(t).toContain('Line up your gym easier weeks');
    expect(t).toContain('the same as the rides.');
    expect(t).not.toContain('the same as the runs');
  });
});

describe('a session ticked off on a ride or swim plan: its own word for Strava', () => {
  /** A `dist` goal plan with a session done today (made up), its sheet's words. */
  const sheetFor = (dist: Goal['dist'], act: CardioLog['act']): string => {
    pin();
    setDocs({ [T]: { cardio: [{ id: 'g1', act, mins: 40 }] } }, (c) => {
      const g: Goal = { dist, date: addD(T, 90), days: [2, 4, 6], longDay: 6, from: 90, start: wkStart(T) };
      Object.assign(c, ok(saveCardio(c, { ...defaultCardio(wkStart(T)), own: true, goal: g }, wkStart(T))));
    });
    return text(html('CardioLogSheet', { d: T, id: 'g1' }));
  };
  it('a ride says rides, a swim swims, a class sessions; never runs', () => {
    expect(sheetFor('ride100', 'cycle')).toContain('Your rides can stay in Strava');
    expect(sheetFor('swim1500', 'swim')).toContain('Your swims can stay in Strava');
    expect(sheetFor('ride100', 'class')).toContain('Your sessions can stay in Strava');
    for (const [d, a] of [
      ['ride100', 'cycle'],
      ['swim1500', 'swim'],
      ['ride100', 'class'],
    ] as const)
      expect(sheetFor(d, a)).not.toContain('Your runs');
  });
  it('a run plan’s run as before', () => {
    expect(sheetFor('half', 'run')).toContain(
      "Saving ticks it off. Your runs can stay in Strava: this is only for the plan's next steps.",
    );
  });
});

describe('the no-running gate (6 to 12 weeks after the birth)', () => {
  const plan = (dist: Goal['dist']): CardioPlan => ({
    ...defaultCardio(T),
    own: true,
    goal: { dist, date: addD(T, 90), days: [2, 4, 6], longDay: 6, from: 90, start: wkStart(T) },
  });
  it('takes away a running goal only: a ride or swim goal stays', () => {
    const g = { ...NO_GATES, noRun: addD(T, 30) };
    expect(cardioWanted(plan('half'), g)?.goal).toBeUndefined();
    expect(cardioWanted(plan('ride100'), g)).toBeNull();
    expect(cardioWanted({ ...plan('swim1500'), goal: { ...plan('swim1500').goal, from: 800 } as Goal }, g)).toBeNull();
    // A stop still takes every goal.
    expect(cardioWanted(plan('ride100'), { ...NO_GATES, stop: true })?.goal).toBeUndefined();
  });
  it('Train for something offers no run while the gate is on, from the answers and the clock; after it, runs again', () => {
    // A birth said "6 to 12 weeks ago" a week before T: no runs until five weeks after T.
    const sheetOn = (d: string): string => {
      pin(d);
      setDocs({}, (c) => {
        c.settings.sex = 'female';
        c.settings.health = { v: 1, baby: 'had', ago: 'w6', agoOn: addD(T, -7) };
      });
      return text(html('GoalSheet'));
    };
    const during = sheetOn(T);
    for (const w of ['5k', '10k', 'Half marathon', 'Marathon']) expect(during).not.toContain(w);
    expect(during).toContain('100 km ride');
    expect(during).toContain('1500 m swim');
    // The day before the gate ends, still none; on that day the Run choices are back.
    expect(sheetOn(addD(T, 34))).not.toContain('Half marathon');
    const after = sheetOn(addD(T, 35));
    for (const w of ['5k', '10k', 'Half marathon', 'Marathon', '100 km ride']) expect(after).toContain(w);
  });
});

describe('Steps in hard sessions: the switches only with a hard session, in every kind of week', () => {
  const withWeek = (p: Partial<CardioPlan>): void => {
    pin();
    setDocs({}, (c: Cfg) => {
      c.settings.start = wkStart(T);
      Object.assign(c, ok(saveCardio(c, { ...defaultCardio(wkStart(T)), ...p }, wkStart(T))));
    });
  };
  const hasHard = (p: Partial<CardioPlan>): boolean =>
    weekPlan({ plan: { ...defaultCardio(wkStart(T)), ...p }, date: T }).sessions.some(
      (s) => hardSteps(s, undefined) != null,
    );
  it('a suggested week with no hard session has none; one with a hard session has them', () => {
    const easy: Partial<CardioPlan> = { perWeek: 1 };
    expect(hasHard(easy)).toBe(false);
    withWeek(easy);
    expect(text(html('CardioPlanPage'))).not.toContain('Steps in hard sessions');
  });
  it('your own week with a hard session has them; without one, none', () => {
    const hard: Partial<CardioPlan> = {
      own: true,
      fixed: [{ id: 'c1', day: 2, act: 'run', type: 'intervals', fmt: 'i400', mins: 40 }],
    };
    withWeek(hard);
    expect(text(html('CardioPlanPage'))).toContain('Steps in hard sessions');
    withWeek({ own: true, fixed: [{ id: 'c1', day: 2, act: 'run', type: 'easy', mins: 40 }] });
    expect(text(html('CardioPlanPage'))).not.toContain('Steps in hard sessions');
  });
});

describe('strings', () => {
  it('an old stored course (cut, owner 22 Dec) is read harmlessly and changes nothing', () => {
    const old = { d: '10k', mins: 60, on: T, course: 'hilly' } as unknown as RecentTime;
    expect(recentWords(old, '10k')).toBe('About 60 minutes for 10k.');
    expect(
      cleanGoal({ dist: '10k', days: [2, 4, 6], longDay: 6, from: 40, start: wkStart(T), recent: old })?.recent,
    ).toEqual({ d: '10k', mins: 60, on: T });
  });
  it('the swim’s label, and the footer without “at most”', () => {
    near('swim1500', 60);
    const t = text(html('GoalSheet'));
    expect(t).toContain('Longest swim without stopping, last 30 days (metres)');
    expect(t).toContain('Long swims step up by about a tenth, with an easier week after every four.');
    expect(t).not.toContain('at most');
  });
});
