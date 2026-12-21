// Running batch 2, items 14–18 (owner 18 Dec, recommended answers): "Train for something". Long runs step by the agreed
// rule with an easier week after four; the plan counts back from race day; a short date says what it reaches; far
// too short isn't built (Q6); the marathon tapers three weeks (Q7); newer runners keep long runs to an hour (Q8); no
// date builds and holds; the race isn't your longest run; after race day, "What next?"; after a gap, a rebuild.
// Made-up data only.
import { describe, expect, it } from 'vitest';
import { addD, dow, wkStart } from '../../src/shared/model/dates.ts';
import { type CardioPlan, cleanCardio, defaultCardio, longestBefore, weekPlan } from '../../src/shared/model/cardio.ts';
import { cardioCards } from '../../src/shared/model/cardiocards.ts';
import { emptyStore } from '../../src/shared/model/coach.ts';
import { defaultCfg } from '../../src/shared/model/defaults.ts';
import { saveCardio } from '../../src/shared/model/exerciseplan.ts';
import { defaultGoals } from '../../src/shared/model/goals.ts';
import {
  buildGoal,
  cleanGoal,
  earliestDate,
  fitWords,
  type Goal,
  goalRuns,
  finishedFrom,
  goalWeekAt,
  laterFit,
  legsBefore,
  longSteps,
  nearRace,
  LEG_PATTERNS,
  shorterFit,
} from '../../src/shared/model/goalplan.ts';
import type { Cfg } from '../../src/shared/model/types.ts';
import { MON } from '../fixtures.ts';

const longs = (from: number, to: number) => longSteps(from, to).map((s) => (s.easier ? `(${s.long})` : `${s.long}`));
// Saturday race days, n weeks on from MON's week (week 1 is MON's).
const sat = (weeksOn: number): string => addD(MON, (weeksOn - 1) * 7 + 5);
const G = (o: Partial<Goal> = {}): Goal => ({ dist: 'half', days: [2, 4, 6], longDay: 6, from: 60, start: MON, ...o });

describe('long-run steps (§2.6.1)', () => {
  it('matches the reference tables', () => {
    expect(longs(30, 60)).toEqual(['35', '40', '45', '50', '(35)', '55', '60']);
    expect(longs(60, 120)).toEqual(['65', '70', '75', '80', '(55)', '85', '90', '95', '100', '(65)', '110', '120']);
    expect(longs(120, 210)).toEqual(['130', '140', '150', '165', '(110)', '180', '195', '210']);
    expect(longSteps(60, 60)).toEqual([]);
  });
  it('no step is more than 10% (5 minutes always allowed) on the longest so far', () => {
    let longest = 45;
    for (const s of longSteps(45, 195)) {
      if (!s.easier) {
        expect(s.long - longest).toBeLessThanOrEqual(Math.max(5, longest * 0.1));
        longest = s.long;
      }
    }
  });
});

describe('the date check (§2.13)', () => {
  it('enough weeks: spare weeks go first as easy weeks, then the steps, then the taper', () => {
    const b = buildGoal(G({ date: sat(20) }));
    expect(b.fit).toBe('ok');
    expect(b.have).toBe(20);
    expect(b.need).toBe(14);
    expect(b.spare).toBe(6);
    expect(b.weeks).toHaveLength(20);
    expect(b.weeks[0]).toMatchObject({ kind: 'base', long: 60, no: 1, of: 20 });
    expect(b.weeks.at(-1)?.kind).toBe('race');
    expect(b.weeks.at(-2)).toMatchObject({ kind: 'taper', long: 70 }); // 60% of the 2-hour peak
    expect(b.weeks.at(-3)).toMatchObject({ kind: 'build', long: 120 }); // the peak, never an easier week
    expect(fitWords(G({ date: sat(20) }), b)).toBe('20 weeks to go. Your plan takes 14; the first 6 are easy weeks.');
  });
  it('short: never bigger steps; says what it reaches; four choices follow', () => {
    const g = G({ date: sat(10) }),
      b = buildGoal(g);
    expect(b.fit).toBe('short');
    expect(b.reach).toBe(95);
    expect(fitWords(g, b)).toBe(
      'There are 10 weeks to go. Stepping up from your 1 hour run gets to about 1 h 35 min by then.',
    );
    expect(earliestDate(g)).toBe(sat(14));
    expect(shorterFit(g)).toBe('10k');
  });
  it('far too short: a marathon under 10 weeks, a half under 6, or a long run topping out under the floor', () => {
    expect(buildGoal(G({ dist: 'marathon', from: 120, date: sat(9) })).fit).toBe('far');
    expect(buildGoal(G({ date: sat(5), from: 110 })).fit).toBe('far');
    expect(buildGoal(G({ date: sat(5), from: 120 })).fit).toBe('far'); // under 6 weeks, even at the target
    expect(buildGoal(G({ dist: '10k', from: 20, date: sat(3) })).fit).toBe('far');
    expect(buildGoal(G({ dist: '5k', from: 20, date: sat(1) })).fit).not.toBe('far'); // a 5k is never refused
  });
  it('newer runners: long runs stay at an hour, so a half marathon isn’t built yet', () => {
    const g = G({ newer: true, date: sat(20) }),
      b = buildGoal(g);
    expect(b.fit).toBe('far');
    expect(fitWords(g, b)).toContain('Long runs stay at an hour in your first six months');
    const tenK = buildGoal({ ...g, dist: '10k', from: 30 });
    expect(Math.max(...tenK.weeks.map((w) => w.long ?? 0))).toBeLessThanOrEqual(60);
  });
});

describe('the taper (§2.10)', () => {
  it('marathon: three weeks by default, each lower than the one before; two on request', () => {
    const g = G({ dist: 'marathon', from: 120, date: sat(16) }),
      b = buildGoal(g),
      last3 = b.weeks.slice(-3);
    expect(last3.map((w) => w.kind)).toEqual(['taper', 'taper', 'race']);
    expect(last3[0]?.long).toBeLessThanOrEqual(120);
    expect(last3[1]?.long).toBeLessThanOrEqual(90);
    expect((last3[0]?.easy ?? 0) > (last3[1]?.easy ?? 0)).toBe(true);
    expect(
      buildGoal({ ...g, taper2: true })
        .weeks.slice(-2)
        .map((w) => w.kind),
    ).toEqual(['taper', 'race']);
  });
  it('race week: nothing the day before or after the race; the race on its day', () => {
    const g = G({ date: sat(20) }),
      runs = goalRuns(g, sat(20));
    expect(runs.find((r) => r.kind === 'race')).toMatchObject({ day: 6, km: 21.1 });
    expect(runs.some((r) => r.day === 5)).toBe(false);
    expect(runs.find((r) => r.day === 2)?.kind).toBe('easy');
  });
});

describe('weeks and runs', () => {
  it('a hard session for experienced runners on three runs, furthest from the long run; none for newer or walk plans', () => {
    const g = G({ date: sat(20) }),
      build = buildGoal(g).weeks.find((w) => w.kind === 'build');
    expect(build?.hard).toBe('tempo');
    const runs = goalRuns(g, build?.monday ?? MON);
    expect(runs.find((r) => r.kind === 'hard')?.day).toBe(2);
    expect(buildGoal({ ...g, walk: true }).weeks.some((w) => w.hard)).toBe(false);
    expect(buildGoal({ ...g, dist: '10k', newer: true, from: 30 }).weeks.some((w) => w.hard)).toBe(false);
    expect(buildGoal({ ...g, days: [3, 6], dist: '10k' }).weeks.some((w) => w.hard)).toBe(false);
  });
  it('no date: builds to the distance and holds there, with the easier week in its place', () => {
    const g = G({ dist: '10k', from: 30 }),
      b = buildGoal(g);
    expect(b.weeks.at(-1)).toMatchObject({ kind: 'hold', long: 65 });
    const later = goalWeekAt(g, addD(MON, 7 * 40));
    expect(['hold', 'easier']).toContain(later?.kind);
    const held = Array.from({ length: 5 }, (_, k) => goalWeekAt(g, addD(MON, 7 * (b.need + k)))?.kind);
    expect(held.filter((k) => k === 'easier')).toHaveLength(1);
  });
  it('after the race: short easy runs; the marathon’s first week from Thursday', () => {
    const g = G({ dist: 'marathon', from: 120, date: sat(16), days: [1, 3, 6] }),
      w = goalWeekAt(g, sat(17));
    expect(w).toMatchObject({ kind: 'after', easy: 20 });
    expect(goalRuns(g, sat(17)).map((r) => r.day)).toEqual([6]);
  });
  it('the week in the cardio plan: runs as "g" and the day, the race as "race", your ride kept round them', () => {
    const g = G({ date: sat(20) }),
      plan: CardioPlan = {
        ...defaultCardio(MON),
        own: true,
        fixed: [
          { id: 'c1', act: 'run', day: 6, type: 'long', km: 10, keep: true },
          { id: 'c2', act: 'cycle', day: 2, type: 'easy', mins: 45, any: true },
        ],
        goal: g,
      };
    const w = weekPlan({ plan, date: MON });
    expect(w.sessions.filter((s) => s.act === 'run').map((s) => s.id)).toEqual(['g2', 'g4', 'g6']);
    expect(w.sessions.find((s) => s.id === 'g6')).toMatchObject({
      type: 'long',
      mins: 60,
      desc: '60 min, chatty pace',
    });
    const ride = w.sessions.find((s) => s.id === 'c2');
    expect(ride && [2, 4, 6].includes(ride.day)).toBe(false);
    expect(w.sessions.some((s) => s.id === 'c1')).toBe(false);
    const rw = weekPlan({ plan, date: sat(20) });
    expect(rw.sessions.find((s) => s.id === 'race')).toMatchObject({ km: 21.1, desc: 'Race day: 21.1 km' });
    const walk = weekPlan({ plan: { ...plan, goal: { ...g, walk: true } }, date: MON });
    expect(walk.sessions.find((s) => s.id === 'g6')?.desc).toBe('60 min: run 9 min, walk 1 min, chatty pace');
  });
  it('the race isn’t your longest run', () => {
    const logs: Record<string, { id: string; act: 'run'; km?: number; mins?: number }[]> = {
      [addD(MON, 2)]: [{ id: 'race', act: 'run', km: 21.1, mins: 130 }],
      [addD(MON, 1)]: [{ id: 'g2', act: 'run', mins: 40 }],
    };
    expect(longestBefore(addD(MON, 6), (d) => logs[d])?.by?.run?.mins).toBe(40);
  });
});

describe('review fixes', () => {
  it('a later date always builds; a marathon under 10 weeks offers one 10 weeks out at least', () => {
    const g = G({ dist: 'marathon', from: 150, date: sat(9) });
    expect(buildGoal(g).fit).toBe('far');
    const d = laterFit(g);
    expect(d && d > sat(9)).toBe(true);
    expect(buildGoal({ ...g, date: d ?? '' }).fit).toMatch(/ok|little/);
    expect(laterFit(G({ newer: true, date: sat(12) }))).toBeNull();
  });
  it('a newer runner’s half with no date isn’t built either, and says why', () => {
    const g = G({ newer: true }),
      b = buildGoal(g);
    expect(b.fit).toBe('far');
    expect(fitWords(g, b)).toContain('first six months');
  });
  it('a Monday race: nothing the Sunday before', () => {
    const mon = addD(MON, 7 * 9), // Monday of week 10
      g = G({ dist: '10k', from: 40, days: [1, 3, 0], longDay: 0, date: mon });
    expect(goalRuns(g, addD(mon, -7)).some((r) => r.day === 0)).toBe(false);
    expect(goalRuns(g, mon).find((r) => r.kind === 'race')?.day).toBe(1);
  });
  it('"What next?" waits for the easy weeks after the race', () => {
    expect(finishedFrom(G({ dist: 'marathon', date: sat(16) }))).toBe(addD(MON, 7 * 19));
    expect(finishedFrom(G({ dist: '5k', date: sat(16) }))).toBe(addD(MON, 7 * 16));
  });
  it('no date: the easier week counts on from the build weeks since the last one', () => {
    const g = G({ dist: '10k', from: 30 }),
      seq = longSteps(30, 65),
      kinds = Array.from({ length: seq.length + 10 }, (_, k) => goalWeekAt(g, addD(MON, 7 * k))?.kind);
    let run = 0;
    for (const k of kinds) {
      run = k === 'easier' ? 0 : run + 1;
      expect(run).toBeLessThanOrEqual(4);
    }
  });
  it('stored goals need enough run days and a date within two years', () => {
    expect(cleanGoal({ ...G(), days: [2, 6] })).toBeUndefined();
    expect(cleanGoal({ ...G(), date: addD(MON, 900) })?.date).toBeUndefined();
  });
});

describe('pick-ups and legs (#20, #25)', () => {
  it('pick-ups on one easy run a week with a hard session, or when switched on; not in base or after weeks', () => {
    const g = G({ date: sat(20) }),
      build = buildGoal(g).weeks.find((w) => w.kind === 'build');
    expect(goalRuns(g, build?.monday ?? MON).filter((r) => r.pickups)).toHaveLength(1);
    const walk = { ...g, walk: true as const };
    expect(goalRuns(walk, build?.monday ?? MON).some((r) => r.pickups)).toBe(false);
    expect(goalRuns({ ...walk, pickups: true }, build?.monday ?? MON).filter((r) => r.pickups)).toHaveLength(1);
    expect(goalRuns({ ...walk, pickups: true }, MON).some((r) => r.pickups)).toBe(false); // a base week
    const plan: CardioPlan = { ...defaultCardio(MON), own: true, fixed: [], goal: { ...walk, pickups: true } };
    expect(weekPlan({ plan, date: build?.monday ?? MON }).sessions.find((s) => s.desc.includes('pick-ups'))?.desc).toBe(
      '40 min, chatty pace, then 3 × 20 s pick-ups',
    );
  });
  it('a plan with a hard session has pick-ups in taper and race week too', () => {
    const g = G({ dist: '10k', from: 50, date: sat(12) }),
      wk = buildGoal(g).weeks;
    expect(wk.some((w) => w.hard)).toBe(true);
    expect(
      goalRuns(g, sat(12))
        .filter((r) => r.pickups)
        .map((r) => r.day),
    ).toEqual([2]);
    const easier = wk.find((w) => w.kind === 'easier');
    if (easier) expect(goalRuns(g, easier.monday).some((r) => r.pickups)).toBe(true);
  });
  it('heavy legs the day before the long run or the hard session are named', () => {
    const g = G({ date: sat(20) }),
      build = buildGoal(g).weeks.find((w) => w.kind === 'build')?.monday ?? MON;
    expect(legsBefore(g, build, [5])).toEqual([6]); // Friday legs, Saturday long run
    expect(legsBefore(g, build, [1])).toEqual([2]); // Monday legs, Tuesday hard run
    expect(legsBefore(g, build, [3])).toEqual([]); // Wednesday legs, Thursday easy
  });
});

describe('lifting near the race (#26)', () => {
  it('the last three weeks to race day, race day included; leg patterns only', () => {
    const g = G({ date: sat(20) });
    expect(nearRace(g, addD(sat(20), -20))).toBe(true);
    expect(nearRace(g, addD(sat(20), -21))).toBe(false);
    expect(nearRace(g, sat(20))).toBe(true);
    expect(nearRace(g, addD(sat(20), 1))).toBe(false);
    expect(nearRace(G(), sat(20))).toBe(false);
    expect(['squat', 'hinge', 'calf'].every((p) => LEG_PATTERNS.has(p))).toBe(true);
    expect(LEG_PATTERNS.has('hpush')).toBe(false);
  });
});

describe('stored', () => {
  it('a goal is made safe', () => {
    expect(cleanGoal({ dist: '10k', days: [6, 2, 2, 9], longDay: 6, from: 5, start: addD(MON, 2), x: 1 })).toEqual({
      dist: '10k',
      days: [2, 6],
      longDay: 6,
      from: 20,
      start: MON,
    });
    expect(cleanGoal({ dist: 'half', days: [2], longDay: 6, from: 60, start: MON })).toBeUndefined();
    expect(cleanGoal({ dist: 'ultra', days: [6], longDay: 6, from: 60, start: MON })).toBeUndefined();
    expect(cleanGoal({ ...G(), date: addD(MON, -3) })?.date).toBeUndefined();
    expect(cleanGoal({ ...G({ dist: 'half' }), taper2: true })?.taper2).toBeUndefined();
    const c = cleanCardio({ ...defaultCardio(MON), goal: G({ date: sat(20) }) });
    expect(c?.goal?.date).toBe(sat(20));
    expect(dow(sat(20))).toBe(6);
  });
});

describe('the cards', () => {
  function withPlan(p: CardioPlan): Cfg {
    const c = defaultCfg();
    c.settings.start = MON;
    c.goals = defaultGoals();
    const r = saveCardio(c, p, MON);
    if (!r.ok) throw new Error(r.problem);
    return r.cfg;
  }
  const plan = (g: Goal): CardioPlan => ({
    ...defaultCardio(MON),
    own: true,
    fixed: [{ id: 'c1', act: 'cycle', day: 3, type: 'easy', mins: 45 }],
    goal: g,
  });
  it('after race day: "Plan finished. What next?" — three equal choices: keep these runs, train for something else, or stop', () => {
    const g = G({ date: sat(20) }),
      c = withPlan(plan(g)),
      t = finishedFrom(g) ?? '',
      card = cardioCards({ cfg: c, store: emptyStore(), today: t, longest: null })[0];
    expect(card).toMatchObject({
      id: 'cardio:goal:done',
      title: 'Plan finished. What next?',
      body: 'Keeping these runs as your week gives runs on Tuesday, Thursday and Saturday, with a 1 hour long run.',
      label: 'Keep these runs as my week',
      link: { label: 'Train for something else', open: 'goal', mid: true },
    });
    expect(card?.alt?.label).toBe('Stop the running plan');
    const r = card?.accept({ cfg: c, store: emptyStore(), today: t, record: (_a, b) => b });
    if (!r?.ok) throw new Error('refused');
    const cp = (r.cfg.exercise as { cardio: CardioPlan }).cardio;
    expect(cp.goal).toBeUndefined();
    expect(cp.fixed.map((s) => [s.act, s.day, s.mins])).toEqual([
      ['cycle', 3, 45],
      ['run', 2, 30],
      ['run', 4, 30],
      ['run', 6, 60],
    ]);
    if (!card?.alt) throw new Error('no alt');
    const s2 = card.alt.accept({ cfg: c, store: emptyStore(), today: t, record: (_a, b) => b });
    if (!s2.ok) throw new Error('refused');
    expect((s2.cfg.exercise as { cardio: CardioPlan }).cardio.fixed.map((s) => s.act)).toEqual(['cycle']);
  });
  it('no rebuild once race day has gone by', () => {
    const g = G({ dist: '10k', from: 50, date: sat(8) }),
      c = withPlan(plan(g)),
      t = addD(sat(8), 3);
    expect(
      cardioCards({ cfg: c, store: emptyStore(), today: t, longest: null, runs: { last: null, longest: 70 } }).map(
        (x) => x.id,
      ),
    ).not.toContain('cardio:goal:gap');
  });
  it('two weeks with no run: rebuild from this week, from your runs since, the date checked again', () => {
    const g = G({ date: sat(20) }),
      c = withPlan(plan(g)),
      t = addD(MON, 7 * 6 + 1),
      none = cardioCards({
        cfg: c,
        store: emptyStore(),
        today: t,
        longest: null,
        runs: { last: addD(t, -3), longest: 70 },
      });
    expect(none).toHaveLength(0);
    const card = cardioCards({
      cfg: c,
      store: emptyStore(),
      today: t,
      longest: null,
      runs: { last: addD(t, -20), longest: 90 },
    })[0];
    expect(card).toMatchObject({ id: 'cardio:goal:gap', title: 'Rebuild your plan?', label: 'Rebuild the plan' });
    const r = card?.accept({ cfg: c, store: emptyStore(), today: t, record: (_a, b) => b });
    if (!r?.ok) throw new Error('refused');
    expect((r.cfg.exercise as { cardio: CardioPlan }).cardio.goal).toMatchObject({ from: 90, start: wkStart(t) });
    // Short now: the choices are in Train for something, so only a note.
    const short = cardioCards({
      cfg: c,
      store: emptyStore(),
      today: t,
      longest: null,
      runs: { last: addD(t, -20), longest: 45 },
    })[0];
    expect(short).toMatchObject({ id: 'cardio:goal:gap', note: true });
    expect(short?.body).toContain('Open Train for something to choose.');
  });
});
