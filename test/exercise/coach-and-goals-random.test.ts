// Phase K, the reviewers' probes as tests: random plans, random goal changes, junk, coach edge cases and the
// trainer's data. Seeded, so every run is the same. Made-up data only.
import { afterEach, describe, expect, it, vi } from 'vitest';
import { cfg } from '../../src/app/lib/docs.ts';
import { phase, planShape, weekNo } from '../../src/app/lib/plan.ts';
import { addD, wkStart } from '../../src/shared/model/dates.ts';
import { defaultCfg } from '../../src/shared/model/defaults.ts';
import { PROGRAMME_EXERCISES } from '../../src/shared/model/programmes.ts';
import type { Cfg, Day, Exercise, SetLog } from '../../src/shared/model/types.ts';
import * as C from '../../src/app/lib/coach.ts';
import * as G from '../../src/app/lib/goals.ts';
import * as T from '../../src/app/lib/trainer.ts';
import * as H from '../../src/shared/model/history.ts';
// Renamed: it isn't a React hook, and it is called in a loop here.
import { MON, useDocs as setDocs } from '../fixtures.ts';

let seed = 12345;
const rnd = (): number => {
  seed = (seed * 1103515245 + 12345) & 0x7fffffff;
  return seed / 0x7fffffff;
};
const ri = (a: number, b: number): number => a + Math.floor(rnd() * (b - a + 1));
const stableJson = (v: unknown): string => C.stable(v);
const legacyWeekText = (d: string): string => {
  const w = weekNo(d),
    n = planShape().weeks;
  return w < 1 ? `Before week 1 of ${n}` : `Week ${Math.min(w, n)} of ${n}`;
};

describe('Keep my end date, on random plans', () => {
  it('200 plans: phase and week label identical to plan.ts on every day, also after storing', () => {
    seed = 12345;
    let checked = 0;
    for (let k = 0; k < 200; k++) {
      const start = addD('2025-01-01', ri(0, 1000)),
        weeks = ri(4, 52);
      setDocs({}, (c) => {
        c.settings.start = start;
        c.settings.weeks = weeks;
      });
      const c0 = structuredClone(cfg()),
        end = addD(wkStart(start), weeks * 7 - 1),
        today = addD(start, ri(-20, weeks * 7 - 1));
      if (today > end) continue;
      const r = G.keepEndDate(G.fromLegacy(c0, today), today);
      if (!r.ok) throw new Error(`${start} ${weeks} ${today}`);
      const loaded = G.loadGoals(JSON.parse(JSON.stringify(G.saveGoals(r.goals))), c0, today);
      expect(loaded.goals).toEqual(r.goals);
      const t = loaded.goals.training;
      for (let d = addD(start, -30); d <= addD(end, 30); d = addD(d, 1)) {
        expect(G.phaseOn(t, d), `${start} ${weeks} ${d}`).toEqual(phase(weekNo(d)));
        if (d <= end) expect(G.headerLabel(t, d)).toBe(legacyWeekText(d));
      }
      checked++;
    }
    expect(checked).toBeGreaterThan(150);
  }, 60_000);
});

describe('the integrated reader on random plans and migration days', () => {
  afterEach(() => vi.useRealTimers());
  it('300 plans: past days, and the kept plan’s days, read exactly as plan.ts shows them', () => {
    seed = 2468;
    const bad: string[] = [];
    let checked = 0;
    for (let n = 0; n < 300; n++) {
      const startOff = ri(-800, 200),
        weeks = [1, 4, 6, 7, 8, 9, 11, 12, 13, 20, 26, 30, 52, 78, 104][ri(0, 14)] ?? 26,
        noStart = rnd() < 0.1,
        today = addD(MON, ri(-100, 400));
      // plan.ts counts a plan with no start from this week, so the clock is set to the migration day.
      vi.useFakeTimers();
      vi.setSystemTime(new Date(`${today}T12:00:00`));
      setDocs({}, (c) => {
        c.settings.start = noStart ? '' : addD(MON, startOff);
        c.settings.weeks = weeks;
        const items = c.workouts[c.order[0] ?? '']?.items ?? [];
        if (items[0]) items[0].blk = [1, 3];
        if (items[1]) items[1].blk = [2];
      });
      const c = structuredClone(cfg()),
        g = G.goalsOf(c, today),
        kept = G.keepEndDate(g, today),
        end = addD(wkStart(c.settings.start || today), weeks * 7 - 1);
      for (let d = addD(today, -420); d < addD(today, 200); d = addD(d, ri(1, 5))) {
        const want = phase(weekNo(d));
        if (d < today) {
          checked++;
          if (stableJson(G.trainingPhase(g, d)) !== stableJson(want))
            bad.push(`${c.settings.start}/${weeks}/${today} ${d}`);
          if (kept.ok && stableJson(G.trainingPhase(kept.goals, d)) !== stableJson(want)) bad.push(`kept ${d}`);
        } else if (kept.ok && d <= end && stableJson(G.trainingPhase(kept.goals, d)) !== stableJson(want))
          bad.push(`kept future ${d}`);
      }
      vi.useRealTimers();
    }
    expect(bad.slice(0, 5)).toEqual([]);
    expect(bad).toHaveLength(0);
    expect(checked).toBeGreaterThan(20000);
  }, 60_000);
});

describe('switching never loses anything, on random sequences', () => {
  it('300 runs of 30 changes: undo is exact, restoring gives back the goal, storing is stable', () => {
    seed = 777;
    for (let k = 0; k < 300; k++) {
      let g = G.defaultGoals();
      const today = addD('2026-01-05', ri(0, 400));
      for (let s = 0; s < 30; s++) {
        const area = (['training', 'study', 'eating'] as const)[ri(0, 2)] ?? 'training',
          op = ri(0, 4),
          before = structuredClone(g);
        let r: G.GoalChange;
        if (op === 0) {
          const st = addD(today, ri(-200, 200));
          r = G.setDated(
            g,
            area,
            {
              start: st,
              end: addD(st, ri(0, 800)),
              phases: (['standard', 'none'] as const)[ri(0, 1)],
            },
            today,
          );
        } else if (op === 1) r = G.setOngoing(g, area, today);
        else if (op === 2) r = G.setDated(g, area, undefined, today);
        else if (op === 3) r = G.finishWith(g, area, (['again', 'ongoing'] as const)[ri(0, 1)] ?? 'again', today);
        else r = G.markShown(g, area, today);
        if (!r.ok) {
          expect(g).toEqual(before);
          continue;
        }
        expect(r.undo).toEqual(before);
        if (op === 2 && area !== 'eating') {
          const prev = before[area];
          if (prev.kind === 'dated') expect(r.goals[area]).toEqual(prev);
          else {
            const { stopped: _, ...was } = prev.was ?? ({} as G.Dated);
            expect(r.goals[area]).toEqual(was);
          }
        }
        g = r.goals;
        expect(G.cleanGoals(JSON.parse(JSON.stringify(G.saveGoals(g))))).toEqual(g);
      }
    }
  });
});

const junk = (depth = 0): unknown => {
  const t = ri(0, depth > 3 ? 5 : 8);
  switch (t) {
    case 0:
      return null;
    case 1:
      return ri(-5, 5) * (rnd() < 0.3 ? 1e9 : 1) + (rnd() < 0.2 ? 0.5 : 0);
    case 2:
      return ['dated', 'ongoing', '2026-02-30', '2026-03-01', '', 'x'.repeat(300), '__proto__'][ri(0, 6)];
    case 3:
      return rnd() < 0.5;
    case 4:
      return undefined;
    case 5:
      return 'NaN';
    case 6:
      return Array.from({ length: ri(0, 4) }, () => junk(depth + 1));
    default: {
      const keys = [
        'v',
        'kind',
        'start',
        'end',
        'phases',
        'was',
        'shown',
        'stopped',
        'migrated',
        'training',
        'study',
        'eating',
        'oldPlan',
        'weeks',
        'lighter',
        'settleIn',
        'revision',
        'dismissed',
        'next',
        'w',
        'on',
        '__proto__',
        'constructor',
      ];
      const o: Record<string, unknown> = {};
      for (let i = 0; i < ri(0, 6); i++) o[keys[ri(0, keys.length - 1)] as string] = junk(depth + 1);
      if (rnd() < 0.5) o.v = 1;
      return JSON.parse(JSON.stringify(o) ?? 'null');
    }
  }
};
describe('junk never breaks anything', () => {
  it('5000 random values: nothing throws, and cleaning twice gives the same', () => {
    seed = 4242;
    const c = defaultCfg();
    for (let k = 0; k < 5000; k++) {
      const j = junk(),
        lg = G.loadGoals(j, c, '2026-12-08');
      expect(G.cleanGoals(G.saveGoals(lg.goals))).toEqual(lg.goals);
      for (const a of G.AREAS) {
        G.headerLabel(lg.goals[a], '2026-12-08', a);
        G.phaseOn(lg.goals[a], '2026-12-08', a);
        G.finishCard(lg.goals, a, '2026-12-08', 'today');
        G.freshPages(lg.goals[a]);
      }
      G.trainingPhase(lg.goals, '2026-12-08');
      G.oldPlanNote(lg.goals, '2026-12-08', 'today');
      const s = C.loadCoach(j);
      if (s) expect(C.cleanCoach(C.saveCoach(s))).toEqual(s);
      const cc = C.cleanCoach(j);
      if (cc.v === 1) expect(Object.getPrototypeOf((cc as C.CoachStore).next)).toBe(Object.prototype);
      T.cleanAnswers(j);
    }
  });
});

const ex = (id: string, n: string, step: number, o: Partial<Exercise> = {}): Exercise => ({
  id,
  n,
  sets: 3,
  lo: 6,
  hi: 10,
  w: null,
  step,
  ...o,
});
function planC(items: Exercise[], tweak: (c: Cfg) => void = () => {}): Cfg {
  const c = defaultCfg();
  c.settings.start = MON;
  c.workouts = { a: { name: 'A', lower: true, mins: 45, items } };
  c.order = ['a'];
  c.retired = {};
  c.settings.track = { ...c.settings.track, train: true };
  c.settings.taper = false;
  tweak(c);
  return c;
}
const D = (n: number): string => addD(MON, n);
const inp = (c: Cfg, days: Record<string, Day>, today: string, o: Partial<C.CoachInput> = {}): C.CoachInput => ({
  cfg: c,
  days: Object.keys(days),
  dayOf: (d) => days[d],
  today,
  store: C.emptyStore(),
  ...o,
});
const logD = (e: [string, Record<string, SetLog[]>][]): Record<string, Day> =>
  Object.fromEntries(e.map(([d, s]) => [d, { gym: { choice: 'a', done: true, sets: s } }]));
const S = (w: number | undefined, ...reps: number[]): SetLog[] => reps.map((r) => (w == null ? { r } : { w, r }));

describe('coach edge cases', () => {
  it('no cards for bodyweight, assisted, timed or retired exercises; a set with no weight is just a set', () => {
    const c = planC(
      [
        ex('squat', 'Back squat', 2.5),
        ex('bw', 'Push-up', 0, { lo: 8, hi: 15 }),
        ex('ap', 'Assisted pull-up', 5),
        ex('pl', 'Plank', 0, { u: 'sec', lo: 30, hi: 45 }),
      ],
      (x) => {
        x.retired = { old: { n: 'Old lift' } };
      },
    );
    const days = logD([
      [
        D(0),
        { bw: S(undefined, 15, 15, 15), ap: S(30, 10, 10, 10), pl: S(undefined, 45, 45, 45), old: S(60, 10, 10, 10) },
      ],
      [
        D(3),
        {
          bw: S(undefined, 15, 15, 15),
          ap: S(30, 10, 10, 10),
          pl: S(undefined, 45, 45, 45),
          old: S(60, 10, 10, 10),
          squat: [{ r: 12 }, ...S(60, 10, 10, 10)],
        },
      ],
    ]);
    expect(C.suggestions(inp(c, days, D(4))).map((x) => x.id)).toEqual([]);
  });
  it('accept then undo is exact for every kind, with a real Phase I history already there', () => {
    const c = planC([ex('squat', 'Back squat', 2.5), ex('legpress', 'Leg press', 5)], (x) => {
      x.settings.prog = 'fb3';
      x.settings.progLen = 45;
      x.settings.progPlace = 'gym';
      x.settings.lifts = 4;
    });
    const pre = structuredClone(c);
    pre.settings.lifts = 5;
    const withH = H.withHistory(structuredClone(c), pre, D(1));
    const d = logD([
      [D(20), { legpress: S(100, 12, 12, 12) }],
      [D(23), { legpress: S(100, 12, 12, 12) }],
    ]);
    const cards = C.suggestions(inp(withH, d, D(30), { hurts: ['squat'] }));
    expect(new Set(cards.map((x) => x.kind))).toEqual(new Set(['swap', 'progression', 'days']));
    for (const card of cards) {
      const r = card.accept({ cfg: withH, store: C.emptyStore(), today: D(30), record: H.withHistory });
      if (!r.ok) throw new Error(card.id);
      const u = C.undoAccept({ cfg: r.cfg, store: r.store }, r.undo);
      expect(u.cfg, card.id).toEqual(withH);
      expect(u.store).toEqual(C.emptyStore());
    }
  });
});

describe('coach: junk in logged sets', () => {
  it('missing, NaN and negative weights or reps never throw and bring no cards', () => {
    const c = planC([ex('squat', 'Back squat', 2.5)]);
    const bad = [
      { w: null, r: 10 },
      { w: Number.NaN, r: 10 },
      { w: 60, r: Number.NaN },
      { w: -5, r: 10 },
    ] as unknown as SetLog[];
    const days = logD([
      [D(0), { squat: bad }],
      [D(3), { squat: bad }],
      [D(7), { squat: bad }],
      [D(10), { squat: bad }],
    ]);
    expect(() => C.suggestions(inp(c, days, D(11)))).not.toThrow();
    expect(C.suggestions(inp(c, days, D(11))).map((x) => x.kind)).toEqual([]);
  });
});

describe('the trainer’s words', () => {
  it('every reason, note and card label: straight apostrophes and numbers in words', () => {
    for (const days of [2, 3, 4, 5, 6])
      for (const level of ['new', 'some', 'experienced'] as const)
        for (const aim of ['strength', 'muscle', 'general'] as const)
          for (const place of ['gym', 'home'] as const)
            for (const length of [30, 45, 60] as const) {
              const a: T.Answers = { days, length, level, aim, place, avoid: ['squat', 'deadlift'] },
                r = T.recommend(a);
              const texts = [r.reason];
              for (const cd of r.cards) {
                texts.push(...cd.notes, cd.suits, cd.ifMissed, cd.perMuscle, T.choose(a, cd.id).note ?? '');
              }
              for (const t of texts) {
                expect(t).not.toMatch(/[‘’“”]/);
                const bare = t.replace(/Full [Bb]ody \d|Upper\/[Ll]ower \d|PPL \d|Push, pull, legs \d/g, '');
                expect(bare, t).not.toMatch(/\b\d+\b(?! kg| min|%)/);
              }
            }
  });
});

describe('the trainer’s data', () => {
  it('is deterministic, names real splits, and only offers catalogue exercises, never the same one', () => {
    for (let days = 2; days <= 6; days++)
      for (const level of ['new', 'some', 'experienced'] as const)
        for (const place of ['gym', 'home'] as const)
          for (const length of [30, 45, 60] as const) {
            const a: T.Answers = { days, length, level, aim: 'general', place, avoid: ['lunge', 'squat', 'overhead'] };
            expect(JSON.stringify(T.recommend(a))).toBe(JSON.stringify(T.recommend(structuredClone(a))));
            // Phase L4: every card but "Your own" is a prebuilt split, with its sessions.
            for (const cd of T.recommend(a).cards) if (cd.id !== 'own') expect(cd.sessions.length).toBeGreaterThan(0);
          }
    for (const id of PROGRAMME_EXERCISES)
      for (const place of ['gym', 'home'] as const)
        for (const x of T.alternatives(id, place)) {
          expect(PROGRAMME_EXERCISES).toContain(x.id);
          expect(x.id).not.toBe(id);
        }
  });
});
