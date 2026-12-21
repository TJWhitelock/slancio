// Set-up C8 (Fable's D4, M6, M16; owner, 19 Dec): Walk and Other. Sessions outside the fixed list, on several days
// or every day at once, outside one-a-day, seven-a-week, sessions a week and the hard budget. Walks are easy and
// never take a day; an Other is Easy (suggested) or Hard (a match, a hard class), and a hard one counts in the hard
// count and the key and legs rules. Made-up data only.
import { describe, expect, it } from 'vitest';
import { addD } from '../../src/shared/model/dates.ts';
import {
  type CardioExtra,
  type CardioPlan,
  cleanCardio,
  cleanFrozen,
  defaultCardio,
  extraSessions,
  freezeSession,
  isHard,
  longestBefore,
  removeExtra,
  sessionName,
  setExtra,
  setFixed,
  thawSession,
  weekPlan,
} from '../../src/shared/model/cardio.ts';
import { keyDays } from '../../src/shared/model/gymdays.ts';
import { cleanCfg } from '../../src/shared/model/validate.ts';
import { defaultCfg } from '../../src/shared/model/defaults.ts';
import { MON } from '../fixtures.ts';

const EVERY = [0, 1, 2, 3, 4, 5, 6];
const walk = (o: Partial<CardioExtra> = {}): CardioExtra => ({
  id: 'e1',
  act: 'walk',
  type: 'easy',
  days: EVERY,
  ...o,
});
const match = (o: Partial<CardioExtra> = {}): CardioExtra => ({
  id: 'e2',
  act: 'other',
  name: 'Football',
  type: 'tempo',
  days: [0],
  ...o,
});
const plan = (o: Partial<CardioPlan> = {}): CardioPlan => ({ ...defaultCardio(MON), ...o });

describe('C8: a daily walk and three runs', () => {
  it('the walks are added every day and the three suggested runs still come, on any day', () => {
    const w = weekPlan({ plan: plan({ perWeek: 3, extra: [walk()] }), date: MON });
    expect(w.sessions.filter((s) => s.act === 'walk')).toHaveLength(7);
    expect(w.sessions.filter((s) => s.act === 'run')).toHaveLength(3);
    // Walks never take a day: a run and a walk can share one.
    const runDays = w.sessions.filter((s) => s.act === 'run').map((s) => s.day);
    for (const d of runDays) expect(w.sessions.some((s) => s.act === 'walk' && s.day === d)).toBe(true);
    // Walks are fixed (the person's), easy, never hard or key.
    for (const s of w.sessions.filter((x) => x.act === 'walk')) {
      expect(s.fixed).toBe(true);
      expect(s.hard || s.key).toBe(false);
    }
  });
  it('in your own week too, beside seven set-day sessions (outside one-a-day and seven-a-week)', () => {
    let p = plan({ own: true, fixed: [], perWeek: 1 });
    for (const day of EVERY) {
      const r = setFixed(p, { day, act: 'run', type: 'easy', mins: 30 });
      if (!r.ok) throw new Error(r.reason);
      p = r.plan;
    }
    const x = setExtra(p, { act: 'walk', type: 'easy', days: EVERY });
    if (!x.ok) throw new Error(x.reason);
    const w = weekPlan({ plan: x.plan, date: MON });
    expect(w.sessions).toHaveLength(14);
    expect(x.plan.perWeek).toBe(7);
  });
  it('sessions a week never counts them, and the hard budget is unchanged by walks', () => {
    const base = weekPlan({ plan: plan({ perWeek: 3 }), date: MON }),
      walked = weekPlan({ plan: plan({ perWeek: 3, extra: [walk()] }), date: MON });
    expect(walked.hard).toBe(base.hard);
    expect(walked.sessions.filter((s) => s.act === 'run').map((s) => [s.day, s.type])).toEqual(
      base.sessions.map((s) => [s.day, s.type]),
    );
  });
  it('a walk is never added to a suggested week by itself', () => {
    const w = weekPlan({ plan: plan({ perWeek: 6, acts: ['run', 'cycle'] }), date: MON });
    expect(w.sessions.some((s) => s.act === 'walk' || s.act === 'other')).toBe(false);
  });
});

describe('C8: Other, Easy or Hard', () => {
  it('a hard Other is hard and key and loads the legs; an easy one is neither', () => {
    expect(isHard({ act: 'other', type: 'tempo' })).toBe(true);
    expect(isHard({ act: 'other', type: 'easy' })).toBe(false);
    expect(isHard({ act: 'walk', type: 'tempo' })).toBe(false);
    // Help with a sport (21 Dec, Q7): legs the day after it get the soft note a long run gets.
    expect(keyDays(extraSessions([match()]))).toEqual([{ day: 0, long: true, name: 'football' }]);
    expect(keyDays(extraSessions([match({ type: 'easy' })]))).toEqual([]);
  });
  it('a Sunday match is the week’s hard session: no intervals on top, none Saturday or Monday', () => {
    const w = weekPlan({ plan: plan({ perWeek: 3, extra: [match()] }), date: MON });
    expect(w.sessions.filter((s) => s.act === 'run' && s.hard)).toHaveLength(0);
    expect(w.hard).toBe(1);
    // The long run is a key session: never next to the match.
    const long = w.sessions.find((s) => s.type === 'long');
    expect(long && [6, 1].includes(long.day)).toBe(false);
    // An Other takes its day: nothing suggested on Sunday.
    expect(w.sessions.filter((s) => s.day === 0).map((s) => s.act)).toEqual(['other']);
  });
  it('its name is the session’s name, kept when the week is frozen', () => {
    const w = weekPlan({ plan: plan({ perWeek: 2, extra: [match()] }), date: MON }),
      s = w.sessions.find((x) => x.act === 'other');
    if (!s) throw new Error('no match');
    expect(sessionName(s)).toBe('Football');
    expect(s.desc).toBe('Hard');
    const f = freezeSession(s),
      back = cleanFrozen(JSON.parse(JSON.stringify(f)));
    expect(back).not.toBeNull();
    expect(sessionName(thawSession(back as NonNullable<typeof back>, s.date))).toBe('Football');
    expect(sessionName({ act: 'walk', type: 'easy' })).toBe('Walk');
    expect(sessionName({ act: 'other', type: 'easy' })).toBe('Other');
  });
});

describe('C8: storing', () => {
  it('cleans to at most ten, known days, a name for Other only, Easy or Hard, and minutes in range', () => {
    const c = cleanCardio({
      ...plan(),
      extra: [
        walk({ name: 'no names on walks', type: 'tempo', mins: 45, at: '07:30' }),
        match({ days: [0, 0, 9, 3], name: ` ${'x'.repeat(60)} ` }),
        { id: 'e3', act: 'run', type: 'easy', days: [1] },
        { id: 'e4', act: 'other', type: 'intervals', days: [] },
        ...Array.from({ length: 12 }, (_, i) => walk({ id: `e${i + 5}` })),
      ],
    });
    const x = c?.extra ?? [];
    expect(x).toHaveLength(10);
    expect(x[0]).toEqual({ id: 'e1', act: 'walk', type: 'easy', days: EVERY, mins: 45, at: '07:30' });
    expect(x[1]?.days).toEqual([0, 3]);
    expect(x[1]?.name?.length).toBeLessThanOrEqual(40);
    expect(x.some((e) => e.id === 'e3' || e.id === 'e4')).toBe(false);
  });
  it('the acts list never holds Walk or Other, and fixed sessions never do either', () => {
    const c = cleanCardio({ ...plan(), acts: ['walk', 'run', 'other'], fixed: [{ id: 'c1', day: 1, act: 'walk' }] });
    expect(c?.acts).toEqual(['run']);
    expect(c?.fixed).toEqual([]);
    expect(setFixed(plan(), { day: 1, act: 'other', type: 'easy' }).ok).toBe(false);
  });
  it('the Worker keeps them as given (a round trip through the stored plan)', () => {
    const cfg = { ...defaultCfg(), exercise: { v: 1, cardio: { ...plan(), extra: [walk(), match()] } } };
    const back = cleanCfg(JSON.parse(JSON.stringify(cfg))) as unknown as { exercise: { cardio: CardioPlan } };
    expect(back.exercise.cardio.extra).toEqual([walk(), match()]);
    expect(cleanCfg(JSON.parse(JSON.stringify(back)))).toEqual(back);
  });
  it('setExtra and removeExtra: ids e1, e2…, up to ten, at least one day', () => {
    let p = plan();
    for (let i = 0; i < 10; i++) {
      const r = setExtra(p, { act: 'walk', type: 'easy', days: [1] });
      if (!r.ok) throw new Error(r.reason);
      p = r.plan;
    }
    expect(p.extra?.map((x) => x.id)).toEqual(Array.from({ length: 10 }, (_, i) => `e${i + 1}`));
    expect(setExtra(p, { act: 'walk', type: 'easy', days: [1] })).toEqual({ ok: false, reason: 'too-many' });
    expect(setExtra(plan(), { act: 'walk', type: 'easy', days: [] })).toEqual({ ok: false, reason: 'bad-session' });
    expect(removeExtra(p, 'e3')?.extra?.map((x) => x.id)).not.toContain('e3');
    expect(removeExtra(p, 'e99')).toBeNull();
  });
});

describe('C8: walks never set the longest session', () => {
  it('a 3-hour walk is not the longest; nor is a match', () => {
    const logs: Record<string, { id: string; act: 'walk' | 'other' | 'run'; mins?: number; km?: number }[]> = {
      [addD(MON, -2)]: [
        { id: 'e1', act: 'walk', mins: 180, km: 15 },
        { id: 'e2', act: 'other', mins: 90 },
      ],
      [addD(MON, -3)]: [{ id: 's3', act: 'run', mins: 30, km: 5 }],
    };
    const l = longestBefore(MON, (d) => logs[d]);
    expect(l?.mins).toBe(30);
    expect(l?.km).toBe(5);
  });
});
