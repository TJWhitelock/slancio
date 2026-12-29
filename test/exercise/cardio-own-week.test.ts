// Running batch 1 (owner, 18 Dec; recommended answers at 17:58): the cardio week as your own list of sessions, each
// on a set day or any day, measured by time, distance or a tick, kept the same or built; an easier week offers kept
// sessions shorter (Q5); a run more than double its longest says so with the usual step (Q11); build sessions grow
// at a new block; each activity has its own longest; one line per activity. Made-up data only.
import { describe, expect, it } from 'vitest';
import { addD } from '../../src/shared/model/dates.ts';
import {
  buildSteps,
  type CardioPlan,
  type CardioSession,
  cleanCardio,
  clashes,
  defaultCardio,
  longestBefore,
  setFixed,
  shorterIn,
  shorterText,
  removeFixed,
  toSuggested,
  weekPlan,
} from '../../src/shared/model/cardio.ts';
import { activityLine, ownMeta, ownTitle } from '../../src/app/lib/cardiowords.ts';
import { cardioCards } from '../../src/shared/model/cardiocards.ts';
import { emptyStore } from '../../src/shared/model/coach.ts';
import { defaultCfg } from '../../src/shared/model/defaults.ts';
import { cardioWeek, saveCardio } from '../../src/shared/model/exerciseplan.ts';
import { defaultGoals } from '../../src/shared/model/goals.ts';
import type { Cfg } from '../../src/shared/model/types.ts';
import { MON } from '../fixtures.ts';

const S = (o: Partial<CardioSession> & Pick<CardioSession, 'id' | 'act'>): CardioSession => ({
  day: 6,
  type: 'easy',
  ...o,
});
function own(fixed: CardioSession[], o: Partial<CardioPlan> = {}): CardioPlan {
  return { ...defaultCardio(MON), own: true, fixed, perWeek: fixed.length, ...o };
}
// Tom's example: a 10 km run every Saturday, kept the same, and rides twice, any day, building.
const tom = (): CardioPlan =>
  own([
    S({ id: 'c1', act: 'run', type: 'long', day: 6, km: 10, keep: true }),
    S({ id: 'c2', act: 'cycle', day: 2, mins: 45, any: true }),
    S({ id: 'c3', act: 'cycle', day: 4, mins: 45, any: true }),
  ]);
// 4 + 1: the fifth week is the easier one; block 2 starts in week six.
const EASIER = addD(MON, 28),
  BLOCK2 = addD(MON, 35);

describe('your own week', () => {
  it('the sessions as listed, nothing added: the Saturday run on Saturday, the rides on free days', () => {
    const w = weekPlan({ plan: tom(), date: MON });
    expect(w.sessions).toHaveLength(3);
    expect(w.sessions.find((s) => s.id === 'c1')).toMatchObject({ day: 6, km: 10, fixed: true });
    const rides = w.sessions.filter((s) => s.act === 'cycle');
    expect(new Set(rides.map((s) => s.day)).size).toBe(2);
    for (const r of rides) expect(r.day).not.toBe(6);
  });
  it('an any-day hard session never goes next to another key session or heavy legs', () => {
    const p = own([
      S({ id: 'c1', act: 'run', type: 'long', day: 6, km: 10, keep: true }),
      S({ id: 'c2', act: 'cycle', type: 'tempo', day: 0, mins: 40, any: true }),
    ]);
    const w = weekPlan({ plan: p, date: MON, legs: [{ day: 3 }] }),
      hard = w.sessions.find((s) => s.id === 'c2');
    expect(hard).toBeDefined();
    for (const bad of [5, 0, 2, 4, 3]) expect(hard?.day).not.toBe(bad);
    // Any-day sessions are placed by the rules, so they never make a clash card.
    expect(clashes(p, [{ day: 3 }])).toEqual([]);
  });
  it('a session with nothing to measure is just a tick', () => {
    const w = weekPlan({ plan: own([S({ id: 'c1', act: 'swim', day: 1 })]), date: MON });
    expect(w.sessions[0]).toMatchObject({ act: 'swim' });
    expect(w.sessions[0]?.mins).toBeUndefined();
    expect(w.sessions[0]?.km).toBeUndefined();
  });
  it('swims and rows by the metre', () => {
    const w = weekPlan({ plan: own([S({ id: 'c1', act: 'swim', day: 1, km: 1.5 })]), date: MON });
    expect(w.sessions[0]?.desc).toBe('1500 m, chatty pace');
    expect(ownTitle({ act: 'swim', type: 'easy', km: 0.75 })).toBe('Swim 750 m');
  });
});

describe('easier weeks (Q5): kept sessions are offered shorter, never shortened by themselves', () => {
  it('build sessions shorten; the kept run stays at 10 km', () => {
    const w = weekPlan({ plan: tom(), date: EASIER });
    expect(w.easier).toBe(true);
    expect(w.sessions.find((s) => s.id === 'c1')).toMatchObject({ km: 10, easier: false });
    for (const r of w.sessions.filter((s) => s.act === 'cycle')) expect(r).toMatchObject({ easier: true, mins: 30 });
  });
  it('accepted shorter for that week only', () => {
    const p = shorterIn(tom(), EASIER, 'c1');
    if (!p) throw new Error('no plan');
    expect(weekPlan({ plan: p, date: EASIER }).sessions.find((s) => s.id === 'c1')).toMatchObject({
      km: 7.5,
      easier: true,
    });
    expect(shorterText({ act: 'run', km: 10 })).toBe('7.5 km');
    expect(shorterIn(tom(), EASIER, 'c9')).toBeNull();
  });
});

describe('a run more than double its longest (Q11): size only, with the usual step', () => {
  it('said for runs, from the longest run in the last 30 days', () => {
    const logs: Record<string, { id: string; act: 'run' | 'cycle'; km?: number; mins?: number }[]> = {
      [addD(MON, -3)]: [{ id: 'c1', act: 'run', km: 9 }],
      [addD(MON, -2)]: [{ id: 'c2', act: 'cycle', mins: 120, km: 40 }],
    };
    const longest = longestBefore(MON, (d) => logs[d]);
    expect(longest?.by?.run).toEqual({ km: 9 });
    const p = own([S({ id: 'c1', act: 'run', type: 'long', km: 20 }), S({ id: 'c2', act: 'cycle', day: 2, km: 42 })]),
      w = weekPlan({ plan: p, date: MON, longest });
    // The usual next step is the cap: 10% or 0.5 km more, to 0.1 km (final review S2; L1 review M1).
    expect(w.sessions.find((s) => s.id === 'c1')?.double).toEqual({ longest: 9, next: 9.9, unit: 'km' });
    // A ride is checked against rides (40 km), not the run: 42 km is within 10%.
    expect(w.sessions.find((s) => s.id === 'c2')?.double).toBeUndefined();
    expect(w.sessions.find((s) => s.id === 'c2')?.over).toBeUndefined();
  });
});

describe('build sessions grow at a new block', () => {
  it('about 10% for build sessions only, within each activity’s longest', () => {
    const longest = { by: { cycle: { mins: 60 }, run: { km: 10 } } };
    const steps = buildSteps(tom(), BLOCK2, longest);
    expect(steps.map((s) => s.id)).toEqual(['c2', 'c3']);
    for (const s of steps) expect(s.mins).toBe(50);
    expect(buildSteps(tom(), addD(BLOCK2, 7), longest)).toEqual([]);
    expect(buildSteps(tom(), BLOCK2, null)).toEqual([]);
  });
});

describe('the list itself', () => {
  it('one line per activity, never adding km across activities', () => {
    expect(activityLine(tom(), { n: 2, of: 3 })).toBe('Run 10 km · Ride 1 h 30 min · 2 of 3 done');
    expect(ownMeta(tom().fixed[0] as CardioSession)).toBe('Saturday · long · keep the same');
    expect(ownMeta(tom().fixed[1] as CardioSession)).toBe('Any day · build');
  });
  it('two any-day sessions may share a usual day; two set ones may not', () => {
    const p = tom();
    expect(setFixed(p, { act: 'cycle', type: 'easy', day: 2, any: true }).ok).toBe(true);
    expect(setFixed(p, { act: 'cycle', type: 'easy', day: 6 })).toEqual({ ok: false, reason: 'day-taken' });
    const r = setFixed(p, { act: 'swim', type: 'easy', day: 1 });
    expect(r.ok && r.plan.perWeek).toBe(4);
  });
  it('stored and read back as it was; anything odd dropped', () => {
    const p = shorterIn(tom(), EASIER, 'c1');
    expect(cleanCardio(JSON.parse(JSON.stringify(p)))).toEqual(p);
    const odd = cleanCardio({ ...tom(), own: 'yes', shorter: ['nope', `${EASIER}:c9`], fixed: tom().fixed });
    expect(odd?.own).toBeUndefined();
    expect(odd?.shorter).toBeUndefined();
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
  it('an easier week offers the kept run shorter; accepting makes it 7.5 km that week only', () => {
    const c = withPlan(tom()),
      card = cardioCards({ cfg: c, store: emptyStore(), today: EASIER, longest: null }).find((x) =>
        x.id.startsWith('cardio:shorter:'),
      );
    expect(card).toMatchObject({
      title: 'Easier week',
      body: 'Make Saturday’s 10 km run 7.5 km this week?',
      label: 'Make it shorter',
    });
    if (!card) throw new Error('no card');
    const r = card.accept({ cfg: c, store: emptyStore(), today: EASIER, record: (_a, b) => b });
    if (!r.ok) throw new Error(r.problem);
    expect(cardioWeek(r.cfg, EASIER, null)?.sessions.find((s) => s.id === 'c1')?.km).toBe(7.5);
    expect(cardioWeek(r.cfg, addD(EASIER, 7), null)?.sessions.find((s) => s.id === 'c1')?.km).toBe(10);
    expect(cardioCards({ cfg: c, store: emptyStore(), today: MON, longest: null }).map((x) => x.id)).not.toContain(
      card.id,
    );
  });
  it('a run more than double its longest: the size and the usual step as the button', () => {
    const c = withPlan(own([S({ id: 'c1', act: 'run', type: 'long', km: 20 })])),
      card = cardioCards({ cfg: c, store: emptyStore(), today: MON, longest: { km: 9, by: { run: { km: 9 } } } }).find(
        (x) => x.id === 'cardio:double:c1',
      );
    expect(card).toMatchObject({
      title: 'Saturday run',
      body: 'More than double your longest run in the last 30 days (9 km). 9.9 km is the usual next step.',
      label: 'Make it 9.9 km',
    });
    expect(card?.body).not.toMatch(/injur/i);
  });
  it('build sessions: one card at a new block', () => {
    const c = withPlan(tom()),
      card = cardioCards({
        cfg: c,
        store: emptyStore(),
        today: BLOCK2,
        longest: { by: { cycle: { mins: 60 }, run: { km: 10 } } },
      }).find((x) => x.id === 'cardio:grow');
    expect(card?.body).toMatch(/ride 45 min to 50 min, ride 45 min to 50 min\.$/);
    expect(card?.label).toBe('Build');
  });
});

describe('review fixes (batch 1)', () => {
  it('classes are never offered shorter; swims and rows step down by 50 m, never up', () => {
    expect(shorterText({ act: 'class', mins: 45 })).toBeNull();
    expect(shorterText({ act: 'swim', km: 0.4 })).toBe('300 m');
    expect(shorterText({ act: 'swim', km: 1.5 })).toBe('1100 m');
    const w = weekPlan({ plan: own([S({ id: 'c1', act: 'row', day: 1, km: 2 })]), date: EASIER });
    expect(w.sessions[0]?.km).toBe(1.5);
  });
  it('a hard effort that is just a tick stays a tick: no minutes made up', () => {
    const w = weekPlan({ plan: own([S({ id: 'c1', act: 'run', type: 'tempo', day: 2 })]), date: MON });
    expect(w.sessions[0]?.mins).toBeUndefined();
    expect(w.sessions[0]?.desc).toBe('hard effort');
  });
  it('build steps never pass 10% (down to the 5) or 5 minutes, whichever is larger (L1 re-review)', () => {
    const p = own([75, 90, 135, 180].map((mins, i) => S({ id: `c${i + 1}`, act: 'cycle', day: (i + 1) % 7, mins })));
    expect(buildSteps(p, BLOCK2, { by: { cycle: { mins: 300 } } })).toEqual([
      { id: 'c1', mins: 80 },
      { id: 'c2', mins: 95 },
      { id: 'c3', mins: 145 },
      { id: 'c4', mins: 195 },
    ]);
  });
  it('a build session as long as its longest can still step up by 5 minutes (final review S2)', () => {
    const p = own([S({ id: 'c1', act: 'cycle', day: 2, mins: 40 }), S({ id: 'c2', act: 'run', day: 4, mins: 45 })]);
    expect(buildSteps(p, BLOCK2, { by: { cycle: { mins: 40 }, run: { mins: 45 } } })).toEqual([
      { id: 'c1', mins: 45 },
      { id: 'c2', mins: 50 },
    ]);
  });
  // A small session steps up 5 minutes, as the agreed rule allows (running.md row 6; L1 review S2): no longer held at
  // its length because 10% of it rounds to nothing.
  it('build steps: none for an activity with no log of its own, 5 minutes always allowed, once a block', () => {
    const p = own([
      S({ id: 'c1', act: 'swim', day: 1, km: 1.5 }),
      S({ id: 'c2', act: 'cycle', day: 2, mins: 25 }),
      S({ id: 'c3', act: 'cycle', day: 4, mins: 60 }),
    ]);
    const longest = { by: { cycle: { mins: 90 } } },
      steps = buildSteps(p, BLOCK2, longest);
    expect(steps).toEqual([
      { id: 'c2', mins: 30 },
      { id: 'c3', mins: 65 },
    ]);
    expect(buildSteps({ ...p, grown: BLOCK2 }, BLOCK2, longest)).toEqual([]);
    expect(buildSteps({ ...p, grown: MON }, BLOCK2, longest)).toEqual(steps);
    // A run by distance: 10% or 0.5 km more, whichever is larger, within the cap.
    const r = own([S({ id: 'r1', act: 'run', day: 3, km: 3 })]);
    expect(buildSteps(r, BLOCK2, { by: { run: { km: 4 } } })).toEqual([{ id: 'r1', km: 3.5 }]);
  });
  it('to a suggested week: set-day sessions stay as fixed ones, any-day ones go, keep goes', () => {
    const q = toSuggested(tom());
    expect(q.own).toBeUndefined();
    expect(q.fixed).toEqual([{ id: 'c1', act: 'run', type: 'long', day: 6, km: 10 }]);
    expect(q.perWeek).toBeGreaterThanOrEqual(1);
  });
  it('a removed session takes its accepted "shorter" with it, so a new one with its id starts clean', () => {
    const p = shorterIn(tom(), EASIER, 'c1'),
      r = p && removeFixed(p, 'c1');
    expect(r?.shorter).toBeUndefined();
  });
});
